<?php

namespace App\Services\OAuth;

/** What Cloudbase keeps from a provider's user profile. */
final readonly class OAuthProfile
{
    public function __construct(
        public string $id,
        public ?string $email,
        public bool $emailVerified,
        public ?string $name,
        public ?string $avatarUrl,
    ) {}
}
