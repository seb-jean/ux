<?php

/*
 * This file is part of the Symfony package.
 *
 * (c) Fabien Potencier <fabien@symfony.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

namespace Symfony\UX\Image\Twig;

use Symfony\UX\Image\Renderer\RenderedImage;
use Symfony\UX\TwigComponent\ComponentAttributes;
use Twig\Extra\Html\HtmlAttr\InlineStyle;

/**
 * Builds the HTML of a rendered image, shared by the Twig functions and components.
 *
 * @author Hugo Alliaume <hugo@alliau.me>
 *
 * @internal
 */
final class ImageMarkup
{
    public static function img(RenderedImage $rendered, ComponentAttributes $attributes): string
    {
        $imgAttributes = $rendered->imgAttributes;
        if (false === ($attributes->all()['style'] ?? null)) {
            unset($imgAttributes['style']);
        } else {
            $imgAttributes['style'] = new InlineStyle($imgAttributes['style'] ?? []);
        }

        return '<img'.$attributes->defaults($imgAttributes).' />';
    }

    public static function picture(RenderedImage $rendered, ComponentAttributes $attributes): string
    {
        $sizes = ($attributes->all() + $rendered->imgAttributes)['sizes'] ?? false;

        $html = '<picture>';
        foreach ($rendered->sources as $source) {
            $html .= \sprintf('<source type="%s" srcset="%s"', self::escape($source['type']), self::escape($source['srcset']));
            if (false !== $sizes) {
                $html .= \sprintf(' sizes="%s"', self::escape($sizes));
            }
            $html .= ' />';
        }

        return $html.self::img($rendered, $attributes).'</picture>';
    }

    /**
     * @param array<string, mixed> $attributes
     *
     * @return array<string, mixed>
     */
    public static function normalizeAttributes(array $attributes): array
    {
        if (!\array_key_exists('style', $attributes)) {
            return $attributes;
        }

        $style = $attributes['style'];

        if (is_iterable($style)) {
            // ComponentAttributes renders scalars and AttributeValueInterface values, never a raw array.
            $attributes['style'] = new InlineStyle($style);
        } elseif (null === $style || false === $style) {
            // Both exclude an attribute, here the generated layout style.
            $attributes['style'] = false;
        } else {
            // InlineStyle refuses a plain string; wrap it as a one-element list, which getValue() treats as a pre-formed CSS chunk.
            $attributes['style'] = new InlineStyle([$style]);
        }

        return $attributes;
    }

    private static function escape(string $value): string
    {
        return htmlspecialchars($value, \ENT_QUOTES | \ENT_SUBSTITUTE, 'UTF-8');
    }
}
