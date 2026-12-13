<?php

namespace App\Mail;

use App\Models\Project;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * Every e-mail sent to a project's end users: codes, security notices.
 * Signed with the project's name, never with Cloudbase's.
 */
class AuthMail extends Mailable
{
    use Queueable, SerializesModels;

    /** @param list<string> $lines */
    public function __construct(
        public readonly string $projectName,
        public readonly string $heading,
        public readonly array $lines,
        public readonly ?string $code = null,
        public readonly ?string $footnote = null,
    ) {}

    /** @param list<string> $lines */
    public static function code(Project $project, string $heading, array $lines, string $code, int $minutes): self
    {
        return new self($project->name, $heading, $lines, $code, "Ce code expire dans {$minutes} minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.");
    }

    /** @param list<string> $lines */
    public static function notice(Project $project, string $heading, array $lines): self
    {
        return new self($project->name, $heading, $lines, footnote: 'Vous recevez cet e-mail pour la sécurité de votre compte.');
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: "{$this->heading} — {$this->projectName}");
    }

    public function content(): Content
    {
        return new Content(html: 'emails.auth', text: 'emails.auth-text');
    }
}
