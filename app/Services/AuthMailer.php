<?php

namespace App\Services;

use App\Mail\AuthMail;
use Illuminate\Support\Facades\Mail;

/**
 * Sends end-user e-mails. With BAAS_AUTH_MAIL_QUEUE=true they go through the
 * queue (a worker must run: php artisan queue:work), so a slow mail server
 * never delays sign-in; otherwise they are sent during the request.
 */
class AuthMailer
{
    public function send(string $to, AuthMail $mail): void
    {
        $pending = Mail::to($to);

        config('baas.auth_mail_queue') ? $pending->queue($mail) : $pending->send($mail);
    }
}
