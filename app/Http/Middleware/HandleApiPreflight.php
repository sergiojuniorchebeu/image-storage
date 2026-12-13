<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Answers CORS preflight requests on the API. A preflight carries no key, so
 * the project is unknown here: it is accepted, and the real request is then
 * checked against the project's allowed origins (see EnsureProjectApiKey).
 */
class HandleApiPreflight
{
    public function handle(Request $request, Closure $next): Response
    {
        $origin = $request->headers->get('Origin');

        if ($request->isMethod('OPTIONS') && $origin !== null && $request->is('api/*') && $request->headers->has('Access-Control-Request-Method')) {
            return response('', 204, [
                'Access-Control-Allow-Origin' => $origin,
                'Access-Control-Allow-Methods' => 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
                'Access-Control-Allow-Headers' => 'Content-Type, Authorization, X-Project-Key, Accept',
                'Access-Control-Max-Age' => '600',
                'Vary' => 'Origin',
            ]);
        }

        return $next($request);
    }
}
