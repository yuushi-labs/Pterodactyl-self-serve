<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Exceptions;

use RuntimeException;

/**
 * A business-rule failure whose message can be shown to the signed-in user.
 */
final class SelfServeException extends RuntimeException
{
    public function __construct(string $message, private readonly int $status = 422)
    {
        parent::__construct($message);
    }

    public function status(): int
    {
        return $this->status;
    }
}
