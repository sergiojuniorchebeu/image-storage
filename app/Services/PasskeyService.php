<?php

namespace App\Services;

use App\Exceptions\AuthFlowException;
use App\Models\Project;
use App\Models\ProjectAuthPasskey;
use App\Models\ProjectAuthUser;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use ParagonIE\ConstantTime\Base64UrlSafe;
use Symfony\Component\Serializer\Encoder\JsonEncode;
use Symfony\Component\Serializer\Normalizer\AbstractObjectNormalizer;
use Symfony\Component\Serializer\SerializerInterface;
use Throwable;
use Webauthn\AttestationStatement\AttestationStatementSupportManager;
use Webauthn\AuthenticatorAssertionResponse;
use Webauthn\AuthenticatorAssertionResponseValidator;
use Webauthn\AuthenticatorAttestationResponse;
use Webauthn\AuthenticatorAttestationResponseValidator;
use Webauthn\AuthenticatorSelectionCriteria;
use Webauthn\CeremonyStep\CeremonyStepManagerFactory;
use Webauthn\CredentialRecord;
use Webauthn\Denormalizer\WebauthnSerializerFactory;
use Webauthn\PublicKeyCredential;
use Webauthn\PublicKeyCredentialCreationOptions;
use Webauthn\PublicKeyCredentialDescriptor;
use Webauthn\PublicKeyCredentialParameters;
use Webauthn\PublicKeyCredentialRequestOptions;
use Webauthn\PublicKeyCredentialRpEntity;
use Webauthn\PublicKeyCredentialUserEntity;

/**
 * WebAuthn passkeys (Face ID, Touch ID, Android biometrics, security keys).
 * Cloudbase only ever stores public keys; biometrics stay on the device.
 */
class PasskeyService
{
    private const TIMEOUT_MS = 60_000;

    private ?SerializerInterface $serializer = null;

    public function __construct(
        private readonly AuthSessionService $sessions,
        private readonly AuthOtpService $codes,
    ) {}

    /** @return array{challenge_id: string, options: array<string, mixed>} */
    public function registrationOptions(Project $project, ProjectAuthUser $user): array
    {
        $options = $this->creationOptions($project, $user->email, $user->uuid, $user->name, $user->passkeys()->get()->map($this->descriptor(...))->all());

        return $this->remember('register', $project, $options, ['user_id' => $user->id]);
    }

    /**
     * Passkey-only sign-up, step 1. The account does not exist yet: its future
     * id is reserved and, by default, a code is e-mailed to prove the address.
     *
     * @return array{challenge_id: string, options: array<string, mixed>, verification_required: bool, debug_code: ?string}
     */
    public function signUpOptions(Project $project, string $email, ?string $name): array
    {
        $config = $project->authProvider('passkey');

        if (! $config->setting('allow_signup')) {
            throw new AuthFlowException('L’inscription par passkey est désactivée pour ce projet.', 'signup_disabled', 403);
        }

        $this->assertEmailAvailable($project, $email);

        $verificationRequired = (bool) $config->setting('require_email_verification');
        $debugCode = null;
        if ($verificationRequired) {
            try {
                $debugCode = $this->codes->issue($project, $email, AuthOtpService::VERIFY_EMAIL);
            } catch (\RuntimeException $exception) {
                throw new AuthFlowException($exception->getMessage(), 'too_many_requests', 429);
            }
        }

        $uuid = (string) Str::uuid();
        $flow = $this->remember('signup', $project, $this->creationOptions($project, $email, $uuid, $name, []), [
            'email' => $email,
            'name' => $name,
            'uuid' => $uuid,
            'verification_required' => $verificationRequired,
        ]);

        return [...$flow, 'verification_required' => $verificationRequired, 'debug_code' => $debugCode];
    }

    /**
     * Passkey-only sign-up, step 2: checks the e-mailed code (if required)
     * and the new credential, then creates the account and its passkey.
     *
     * @param  array<string, mixed>  $credential
     * @return array<string, mixed> session payload
     */
    public function signUp(Project $project, string $challengeId, array $credential, ?string $code, ?string $passkeyName): array
    {
        $key = "passkey:signup:{$challengeId}";
        $pending = Cache::get($key);

        if (! is_array($pending) || $pending['project_id'] !== $project->id) {
            throw new AuthFlowException('Défi expiré ou invalide. Recommencez.', 'invalid_challenge', 422);
        }

        // A wrong code keeps the challenge alive (the code has its own attempt limit).
        if ($pending['verification_required']) {
            if ($code === null) {
                throw new AuthFlowException('Saisissez le code reçu par e-mail.', 'invalid_code', 422);
            }
            try {
                $this->codes->consume($project, $pending['email'], $code, AuthOtpService::VERIFY_EMAIL);
            } catch (\RuntimeException $exception) {
                throw new AuthFlowException($exception->getMessage(), 'invalid_code', 422);
            }
        }

        Cache::forget($key);
        $options = $this->serializer()->deserialize($pending['options'], PublicKeyCredentialCreationOptions::class, 'json');
        $record = $this->validateCreation($project, $options, $credential);

        $user = DB::transaction(function () use ($project, $pending, $record, $passkeyName): ProjectAuthUser {
            $this->assertEmailAvailable($project, $pending['email']);

            $user = $project->authUsers()->make(['email' => $pending['email'], 'name' => $pending['name']]);
            $user->forceFill([
                'uuid' => $pending['uuid'],
                'email_verified_at' => $pending['verification_required'] ? now() : null,
            ])->save();

            $this->storePasskey($project, $user, $record, $passkeyName);

            return $user;
        });

        return $this->sessions->start($user, 'passkey');
    }

    /** @param list<PublicKeyCredentialDescriptor> $exclude */
    private function creationOptions(Project $project, string $email, string $userHandle, ?string $name, array $exclude): PublicKeyCredentialCreationOptions
    {
        return PublicKeyCredentialCreationOptions::create(
            rp: PublicKeyCredentialRpEntity::create($this->rpName($project), $this->rpId($project)),
            user: PublicKeyCredentialUserEntity::create($email, $userHandle, $name ?: $email),
            challenge: random_bytes(32),
            pubKeyCredParams: [
                // The algorithms the validator verifies by default.
                PublicKeyCredentialParameters::createPk(-7),   // ES256
                PublicKeyCredentialParameters::createPk(-257), // RS256
            ],
            authenticatorSelection: AuthenticatorSelectionCriteria::create(
                userVerification: AuthenticatorSelectionCriteria::USER_VERIFICATION_REQUIREMENT_REQUIRED,
                residentKey: AuthenticatorSelectionCriteria::RESIDENT_KEY_REQUIREMENT_REQUIRED,
            ),
            attestation: PublicKeyCredentialCreationOptions::ATTESTATION_CONVEYANCE_PREFERENCE_NONE,
            excludeCredentials: $exclude,
            timeout: self::TIMEOUT_MS,
        );
    }

    public function register(Project $project, ProjectAuthUser $user, string $challengeId, array $credential, ?string $name): ProjectAuthPasskey
    {
        $flow = $this->recall('register', $project, $challengeId, PublicKeyCredentialCreationOptions::class);
        if (($flow['user_id'] ?? null) !== $user->id) {
            throw new AuthFlowException('Ce défi n’appartient pas à cet utilisateur.', 'invalid_challenge', 422);
        }

        return $this->storePasskey($project, $user, $this->validateCreation($project, $flow['options'], $credential), $name);
    }

    /** @param array<string, mixed> $credential */
    private function validateCreation(Project $project, PublicKeyCredentialCreationOptions $options, array $credential): CredentialRecord
    {
        $publicKeyCredential = $this->credential($credential);
        if (! $publicKeyCredential->response instanceof AuthenticatorAttestationResponse) {
            throw new AuthFlowException('Réponse d’enregistrement attendue.', 'invalid_credential', 422);
        }

        try {
            return AuthenticatorAttestationResponseValidator::create($this->ceremonies($project)->creationCeremony())
                ->check($publicKeyCredential->response, $options, $this->rpId($project));
        } catch (Throwable $exception) {
            throw new AuthFlowException('Passkey refusée : '.$exception->getMessage(), 'invalid_credential', 422);
        }
    }

    private function storePasskey(Project $project, ProjectAuthUser $user, CredentialRecord $record, ?string $name): ProjectAuthPasskey
    {
        $credentialId = Base64UrlSafe::encodeUnpadded($record->publicKeyCredentialId);
        if ($project->authPasskeys()->where('credential_id', $credentialId)->exists()) {
            throw new AuthFlowException('Cette passkey est déjà enregistrée.', 'credential_exists', 422);
        }

        return $user->passkeys()->create([
            'project_id' => $project->id,
            'credential_id' => $credentialId,
            'name' => $name ?: $this->defaultName($record),
            'record' => $this->serializer()->serialize($record, 'json'),
            'transports' => $record->transports,
            'aaguid' => $record->aaguid->toRfc4122(),
            'backed_up' => (bool) $record->backupStatus,
        ]);
    }

    /** @return array{challenge_id: string, options: array<string, mixed>} */
    public function loginOptions(Project $project, ?string $email): array
    {
        // With an e-mail we list that user's passkeys; without, the device
        // offers its discoverable passkeys for this domain.
        $allow = [];
        if ($email !== null) {
            $user = $project->authUsers()->where('email', $email)->first();
            $allow = $user?->passkeys()->get()->map($this->descriptor(...))->all() ?? [];
        }

        $options = PublicKeyCredentialRequestOptions::create(
            challenge: random_bytes(32),
            rpId: $this->rpId($project),
            allowCredentials: $allow,
            userVerification: PublicKeyCredentialRequestOptions::USER_VERIFICATION_REQUIREMENT_REQUIRED,
            timeout: self::TIMEOUT_MS,
        );

        return $this->remember('login', $project, $options);
    }

    /** @return array<string, mixed> session payload */
    public function login(Project $project, string $challengeId, array $credential): array
    {
        $flow = $this->recall('login', $project, $challengeId, PublicKeyCredentialRequestOptions::class);
        $publicKeyCredential = $this->credential($credential);

        if (! $publicKeyCredential->response instanceof AuthenticatorAssertionResponse) {
            throw new AuthFlowException('Réponse d’authentification attendue.', 'invalid_credential', 422);
        }

        $passkey = $project->authPasskeys()
            ->where('credential_id', Base64UrlSafe::encodeUnpadded($publicKeyCredential->rawId))
            ->first();

        if ($passkey === null) {
            throw new AuthFlowException('Passkey inconnue pour ce projet.', 'invalid_credential', 401);
        }

        try {
            /** @var CredentialRecord $record */
            $record = $this->serializer()->deserialize($passkey->record, CredentialRecord::class, 'json');
            $updated = AuthenticatorAssertionResponseValidator::create($this->ceremonies($project)->requestCeremony())
                ->check($record, $publicKeyCredential->response, $flow['options'], $this->rpId($project), $publicKeyCredential->response->userHandle);
        } catch (Throwable $exception) {
            throw new AuthFlowException('Passkey refusée : '.$exception->getMessage(), 'invalid_credential', 401);
        }

        $passkey->update([
            'record' => $this->serializer()->serialize($updated, 'json'),
            'backed_up' => (bool) $updated->backupStatus,
            'last_used_at' => now(),
        ]);

        return $this->sessions->start($passkey->user, 'passkey');
    }

    /**
     * Origins the browser/OS may report in clientDataJSON: the RP domain,
     * extra web origins and Android app signing keys.
     *
     * @return list<string>
     */
    public function allowedOrigins(Project $project): array
    {
        $config = $project->authProvider('passkey');
        $rpId = $this->rpId($project);
        $origins = [$rpId === 'localhost' ? 'http://localhost' : "https://{$rpId}", ...($config->setting('origins') ?? [])];

        foreach ($config->setting('android_sha256') ?? [] as $fingerprint) {
            $origins[] = 'android:apk-key-hash:'.self::apkKeyHash($fingerprint);
        }

        return array_values(array_unique($origins));
    }

    /** "AB:CD:…" SHA-256 certificate fingerprint → base64url, as Android reports it. */
    public static function apkKeyHash(string $fingerprint): string
    {
        return Base64UrlSafe::encodeUnpadded((string) hex2bin(str_replace([':', ' '], '', $fingerprint)));
    }

    /** @return array{apple: array<string, mixed>|null, android: list<array<string, mixed>>|null} */
    public function associationFiles(Project $project): array
    {
        $config = $project->authProvider('passkey');
        $iosApps = $config->setting('ios_app_ids') ?? [];
        $package = $config->setting('android_package');
        $fingerprints = $config->setting('android_sha256') ?? [];

        return [
            'apple' => $iosApps === [] ? null : ['webcredentials' => ['apps' => array_values($iosApps)]],
            'android' => ! $package || $fingerprints === [] ? null : [[
                'relation' => ['delegate_permission/common.get_login_creds', 'delegate_permission/common.handle_all_urls'],
                'target' => [
                    'namespace' => 'android_app',
                    'package_name' => $package,
                    'sha256_cert_fingerprints' => array_values(array_map('strtoupper', $fingerprints)),
                ],
            ]],
        ];
    }

    public function rpId(Project $project): string
    {
        $rpId = $project->authProvider('passkey')->setting('rp_id');

        if (! $rpId) {
            throw new AuthFlowException('Les passkeys ne sont pas configurées pour ce projet (domaine manquant).', 'provider_not_configured', 403);
        }

        return $rpId;
    }

    private function assertEmailAvailable(Project $project, string $email): void
    {
        if ($project->authUsers()->where('email', $email)->exists()) {
            throw new AuthFlowException('Un compte existe déjà avec cette adresse. Connectez-vous puis ajoutez une passkey.', 'email_taken', 422);
        }
    }

    private function rpName(Project $project): string
    {
        return $project->authProvider('passkey')->setting('rp_name') ?: $project->name;
    }

    private function ceremonies(Project $project): CeremonyStepManagerFactory
    {
        $factory = new CeremonyStepManagerFactory;
        $factory->setAllowedOrigins($this->allowedOrigins($project));
        $factory->setSecuredRelyingPartyId(['localhost']);

        return $factory;
    }

    /**
     * @return array{challenge_id: string, options: array<string, mixed>}
     */
    private function remember(string $ceremony, Project $project, PublicKeyCredentialCreationOptions|PublicKeyCredentialRequestOptions $options, array $extra = []): array
    {
        $json = $this->serializer()->serialize($options, 'json', [
            AbstractObjectNormalizer::SKIP_NULL_VALUES => true,
            JsonEncode::OPTIONS => JSON_THROW_ON_ERROR,
        ]);
        $challengeId = Str::random(40);

        Cache::put("passkey:{$ceremony}:{$challengeId}", [
            'project_id' => $project->id,
            'options' => $json,
            ...$extra,
        ], now()->addMinutes((int) config('baas.passkey_challenge_ttl_minutes', 5)));

        return ['challenge_id' => $challengeId, 'options' => json_decode($json, true, 512, JSON_THROW_ON_ERROR)];
    }

    /**
     * Single-use challenge lookup.
     *
     * @template T of PublicKeyCredentialCreationOptions|PublicKeyCredentialRequestOptions
     *
     * @param  class-string<T>  $class
     * @return array{options: T, user_id?: int}
     */
    private function recall(string $ceremony, Project $project, string $challengeId, string $class): array
    {
        $flow = Cache::pull("passkey:{$ceremony}:{$challengeId}");

        if (! is_array($flow) || $flow['project_id'] !== $project->id) {
            throw new AuthFlowException('Défi expiré ou invalide. Recommencez.', 'invalid_challenge', 422);
        }

        return [...$flow, 'options' => $this->serializer()->deserialize($flow['options'], $class, 'json')];
    }

    /** @param array<string, mixed> $credential */
    private function credential(array $credential): PublicKeyCredential
    {
        try {
            return $this->serializer()->deserialize(json_encode($credential, JSON_THROW_ON_ERROR), PublicKeyCredential::class, 'json');
        } catch (Throwable) {
            throw new AuthFlowException('Réponse WebAuthn illisible.', 'invalid_credential', 422);
        }
    }

    private function descriptor(ProjectAuthPasskey $passkey): PublicKeyCredentialDescriptor
    {
        return PublicKeyCredentialDescriptor::create('public-key', Base64UrlSafe::decodeNoPadding($passkey->credential_id), $passkey->transports ?? []);
    }

    private function defaultName(CredentialRecord $record): string
    {
        return in_array('internal', $record->transports, true) ? 'Passkey de l’appareil' : 'Clé de sécurité';
    }

    private function serializer(): SerializerInterface
    {
        return $this->serializer ??= (new WebauthnSerializerFactory(AttestationStatementSupportManager::create()))->create();
    }
}
