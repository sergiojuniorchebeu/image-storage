<?php

namespace App\Services\OAuth;

use App\Models\Project;

/** Talks to Google/GitHub with a project's own OAuth client. */
interface OAuthGateway
{
    public function authorizationUrl(Project $project, string $provider, string $state, string $callbackUrl): string;

    /** Exchanges the authorization code of the current callback request. */
    public function profile(Project $project, string $provider, string $callbackUrl): OAuthProfile;
}
