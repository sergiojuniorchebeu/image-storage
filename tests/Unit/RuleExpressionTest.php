<?php

namespace Tests\Unit;

use App\Services\Rules\RuleExpression;
use App\Services\Rules\RuleSyntaxException;
use App\Services\Rules\ServiceRules;
use PHPUnit\Framework\TestCase;

class RuleExpressionTest extends TestCase
{
    private function check(string $rule, array $context = []): bool
    {
        return RuleExpression::parse($rule)->allows([...['auth' => null, 'resource' => null, 'request' => [], 'now' => 1000], ...$context]);
    }

    public function test_it_evaluates_firebase_like_expressions(): void
    {
        $ada = ['auth' => ['uid' => 'u1', 'email' => 'ada@example.com', 'email_verified' => true]];

        $this->assertTrue($this->check('true'));
        $this->assertFalse($this->check('false'));
        $this->assertFalse($this->check('auth != null'));
        $this->assertTrue($this->check('auth != null', $ada));
        $this->assertTrue($this->check('auth != null && resource.owner == auth.uid', [...$ada, 'resource' => ['owner' => 'u1']]));
        $this->assertFalse($this->check('resource.owner == auth.uid', [...$ada, 'resource' => ['owner' => 'u2']]));
        $this->assertTrue($this->check("request.data.title is string && request.data.title != ''", ['request' => ['data' => ['title' => 'Idée']]]));
        $this->assertFalse($this->check('request.data.title is string', ['request' => ['data' => ['title' => 3]]]));
        $this->assertTrue($this->check("'title' in request.data", ['request' => ['data' => ['title' => 'x']]]));
        $this->assertTrue($this->check("resource.data.status in ['draft', 'public']", ['resource' => ['data' => ['status' => 'public']]]));
        $this->assertTrue($this->check('request.size < 5000000 && !(request.size == 0)', ['request' => ['size' => 1200]]));
        $this->assertTrue($this->check('auth.email_verified == true || now > 2000', $ada));
        $this->assertFalse($this->check('auth.email_verified', ['auth' => ['email_verified' => 1]]), 'Only a real true allows.');
        $this->assertTrue($this->check('1 == 1.0'));
    }

    public function test_it_spots_owner_only_rules(): void
    {
        $this->assertTrue(RuleExpression::parse('auth != null && resource.owner == auth.uid')->requiresOwner());
        $this->assertTrue(RuleExpression::parse('auth.uid == resource.owner')->requiresOwner());
        $this->assertFalse(RuleExpression::parse('resource.owner == auth.uid || resource.data.public == true')->requiresOwner());
        $this->assertFalse(RuleExpression::parse('auth != null')->uses('resource'));
    }

    public function test_it_rejects_invalid_rules_with_readable_errors(): void
    {
        foreach (['auth.uid = 1', 'user != null', 'auth != ', "'abc", '(true', 'x is thing', 'true true'] as $rule) {
            try {
                RuleExpression::parse($rule);
                $this->fail("« {$rule} » should not parse.");
            } catch (RuleSyntaxException) {
                $this->addToAssertionCount(1);
            }
        }

        $this->assertSame([], ServiceRules::validate('database', ServiceRules::preset('database', 'owner')));
        $this->assertSame([], ServiceRules::validate('storage', ServiceRules::preset('storage', 'public_read')));
        $this->assertCount(3, ServiceRules::validate('database', [
            'notes' => ['read' => 'user == 1', 'publish' => 'true'],
            'bad name!' => ['read' => 'true'],
        ]));
        $this->assertNotEmpty(ServiceRules::validate('storage', ['update' => 'true']), 'Files cannot be updated.');
        $this->assertNotEmpty(ServiceRules::validate('database', ['a', 'b']));
    }
}
