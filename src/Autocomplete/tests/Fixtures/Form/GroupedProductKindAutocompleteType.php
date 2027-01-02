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
use Symfony\UX\Autocomplete\Form\AsAutocompleteField;
use Symfony\UX\Autocomplete\Form\AutocompleteChoiceType;

#[AsAutocompleteField]
class GroupedProductKindAutocompleteType extends AbstractType
{
    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'choices' => [
                'foods' => ['Bread' => 'bread', 'Cheese' => 'cheese'],
                'toys' => ['Ball' => 'ball', 'Kite' => 'kite'],
                'Other' => 'other',
            ],
            'choice_translation_domain' => 'autocomplete',
            'max_results' => 3,
        ]);
    }

    public function getParent(): string
    {
        return AutocompleteChoiceType::class;
    }
}
