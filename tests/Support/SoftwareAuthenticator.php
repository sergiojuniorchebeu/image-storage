<?php

namespace Tests\Support;

/**
 * A minimal WebAuthn authenticator for tests: real P-256 keys, real CBOR,
 * real ECDSA signatures, so the server-side validation runs for real.
 */
final class SoftwareAuthenticator
{
    private \OpenSSLAsymmetricKey $key;

    public readonly string $credentialId;

    private int $counter = 0;

    public function __construct(private readonly string $rpId, private readonly string $origin)
    {
        $this->key = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1', 'private_key_bits' => 384]);
        $this->credentialId = random_bytes(32);
    }

    /** @param array<string, mixed> $options PublicKeyCredentialCreationOptions JSON */
    public function create(array $options, ?string $origin = null): array
    {
        $clientData = $this->clientData('webauthn.create', $options['challenge'], $origin);
        $details = openssl_pkey_get_details($this->key);
        $coseKey = self::cbor([1 => 2, 3 => -7, -1 => 1, -2 => self::bytes($details['ec']['x']), -3 => self::bytes($details['ec']['y'])]);

        $authData = hash('sha256', $this->rpId, true)
            .chr(0x45) // UP | UV | AT
            .pack('N', $this->counter)
            .str_repeat("\0", 16) // AAGUID
            .pack('n', strlen($this->credentialId)).$this->credentialId
            .$coseKey;

        $attestationObject = self::cbor(['fmt' => 'none', 'attStmt' => [], 'authData' => self::bytes($authData)]);

        return [
            'id' => self::b64($this->credentialId),
            'rawId' => self::b64($this->credentialId),
            'type' => 'public-key',
            'response' => [
                'clientDataJSON' => self::b64($clientData),
                'attestationObject' => self::b64($attestationObject),
                'transports' => ['internal'],
            ],
        ];
    }

    /** @param array<string, mixed> $options PublicKeyCredentialRequestOptions JSON */
    public function get(array $options, string $userHandle, ?string $origin = null): array
    {
        $clientData = $this->clientData('webauthn.get', $options['challenge'], $origin);
        $authData = hash('sha256', $this->rpId, true).chr(0x05).pack('N', ++$this->counter);

        openssl_sign($authData.hash('sha256', $clientData, true), $signature, $this->key, OPENSSL_ALGO_SHA256);

        return [
            'id' => self::b64($this->credentialId),
            'rawId' => self::b64($this->credentialId),
            'type' => 'public-key',
            'response' => [
                'clientDataJSON' => self::b64($clientData),
                'authenticatorData' => self::b64($authData),
                'signature' => self::b64($signature),
                'userHandle' => self::b64($userHandle),
            ],
        ];
    }

    private function clientData(string $type, string $challenge, ?string $origin): string
    {
        return json_encode(['type' => $type, 'challenge' => $challenge, 'origin' => $origin ?? $this->origin, 'crossOrigin' => false], JSON_UNESCAPED_SLASHES);
    }

    public static function b64(string $binary): string
    {
        return rtrim(strtr(base64_encode($binary), '+/', '-_'), '=');
    }

    /** Marks a PHP string as a CBOR byte string (text otherwise). */
    private static function bytes(string $value): object
    {
        return (object) ['bytes' => $value];
    }

    private static function cbor(mixed $value): string
    {
        return match (true) {
            is_object($value) => self::head(2, strlen($value->bytes)).$value->bytes,
            is_int($value) && $value >= 0 => self::head(0, $value),
            is_int($value) => self::head(1, -1 - $value),
            is_string($value) => self::head(3, strlen($value)).$value,
            is_array($value) => self::head(5, count($value)).implode('', array_map(
                fn ($k, $v) => self::cbor($k).self::cbor($v),
                array_keys($value),
                $value,
            )),
        };
    }

    private static function head(int $major, int $length): string
    {
        return match (true) {
            $length < 24 => chr($major << 5 | $length),
            $length < 256 => chr($major << 5 | 24).chr($length),
            $length < 65536 => chr($major << 5 | 25).pack('n', $length),
            default => chr($major << 5 | 26).pack('N', $length),
        };
    }
}
