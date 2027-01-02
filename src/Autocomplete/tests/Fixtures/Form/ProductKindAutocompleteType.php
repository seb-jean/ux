<?php

/*
 * This file is part of the Symfony package.
 *
 * (c) Fabien Potencier <fabien@symfony.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

namespace Symfony\UX\Autocomplete\Tests\Fixtures\Form;

use Symfony\Component\Form\AbstractType;
use Symfony\Component\OptionsResolver\OptionsResolver;
use Symfony\Component\Translation\TranslatableMessage;
use Symfony\UX\Autocomplete\Form\AsAutocompleteField;
use Symfony\UX\Autocomplete\Form\AutocompleteChoiceType;

#[AsAutocompleteField]
class ProductKindAutocompleteType extends AbstractType
{
    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'choices' => [
                'foods' => 'food',
                'toys' => 'toy',
            ],
            'choice_label' => static fn (string $choice, string $key): string|TranslatableMessage => 'toy' === $choice ? new TranslatableMessage($key, [], 'autocomplete') : $key,
            'choice_translation_domain' => 'autocomplete',
        ]);
    }

    public function getParent(): string
    {
        return AutocompleteChoiceType::class;
    }
}
