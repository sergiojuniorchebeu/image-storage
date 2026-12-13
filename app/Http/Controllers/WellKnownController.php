<?php

namespace App\Http\Controllers;

use App\Models\ProjectAuthProvider;
use App\Services\PasskeyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Serves passkey association files when a project's passkey domain points
 * at Cloudbase itself (e.g. a tunnel while testing on a phone). Projects using
 * their own domain publish the files there instead.
 */
class WellKnownController extends Controller
{
    public function apple(Request $request, PasskeyService $passkeys): JsonResponse
    {
        return $this->serve($request, $passkeys, 'apple');
    }

    public function android(Request $request, PasskeyService $passkeys): JsonResponse
    {
        return $this->serve($request, $passkeys, 'android');
    }

    private function serve(Request $request, PasskeyService $passkeys, string $platform): JsonResponse
    {
        $provider = ProjectAuthProvider::query()
            ->with('project')
            ->where('provider', 'passkey')
            ->where('enabled', true)
            ->where('settings->rp_id', strtolower($request->getHost()))
            ->first();

        $file = $provider !== null ? $passkeys->associationFiles($provider->project)[$platform] : null;
        abort_if($file === null, 404);

        return response()->json($file, 200, [], JSON_UNESCAPED_SLASHES);
    }
}
