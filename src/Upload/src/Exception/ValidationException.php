<?php

/*
 * This file is part of the Symfony package.
 *
 * (c) Fabien Potencier <fabien@symfony.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

namespace Symfony\UX\Upload\Exception;

/**
 * Refuses a file.
 *
 * The upload field has its own translated message for the first three reasons.
 * For any other reason, it shows the message of the exception to the user.
 *
 * @author Simon André <smn.andre@gmail.com>
 */
final class ValidationException extends RuntimeException
{
    public const string FILE_TOO_LARGE = 'file_too_large';
    public const string FILE_TYPE_NOT_ALLOWED = 'file_type_not_allowed';
    public const string TOO_MANY_UPLOADS = 'too_many_uploads';
    public const string REFUSED = 'refused';

    public function __construct(
        string $message = '',
        int $code = 0,
        ?\Throwable $previous = null,
        public readonly string $reason = self::REFUSED,
    ) {
        parent::__construct($message, $code, $previous);
    }
}
