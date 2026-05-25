/* Skeleton — reusable shimmer placeholder for loading states.
 *
 * Three variants:
 *   <Skeleton variant="text" />           — single text line
 *   <Skeleton variant="text" rows={3} />  — multi-line text
 *   <Skeleton variant="rect" />           — block (cards, images, table rows)
 *   <Skeleton variant="circle" />         — avatar, icon
 *
 * Sizing:
 *   - width/height accept CSS values ('100%', '120px', '8rem'); numbers
 *     are treated as px.
 *   - text variant defaults to height: 1em so it inherits parent line-height.
 *   - rect variant defaults to height: 1rem; pass height for cards.
 *
 * CSS-only animation (in web.css). prefers-reduced-motion users get a
 * solid block instead of the shimmer.
 */
import type { CSSProperties } from 'react';

export interface SkeletonProps {
  variant?: 'text' | 'rect' | 'circle';
  width?:   string | number;
  height?:  string | number;
  /** For variant='text', how many lines to render. Last line is 60% width. */
  rows?:    number;
  /** Border-radius override. Default: 4px (text/rect), 50% (circle). */
  radius?:  string | number;
  className?: string;
  style?:   CSSProperties;
}

export function Skeleton({
  variant = 'rect',
  width,
  height,
  rows = 1,
  radius,
  className,
  style,
}: SkeletonProps) {
  if (variant === 'text' && rows > 1) {
    return (
      <div className={className} style={style}>
        {Array.from({ length: rows }).map((_, i) => (
          <SkeletonItem
            key={i}
            variant="text"
            width={i === rows - 1 ? '60%' : (width ?? '100%')}
            height={height}
            radius={radius}
            style={{ marginBottom: i === rows - 1 ? 0 : 6 }}
          />
        ))}
      </div>
    );
  }
  return (
    <SkeletonItem
      variant={variant}
      width={width}
      height={height}
      radius={radius}
      className={className}
      style={style}
    />
  );
}

function SkeletonItem({
  variant, width, height, radius, className, style,
}: SkeletonProps) {
  const defaultRadius =
    variant === 'circle' ? '50%' :
    variant === 'text'   ? '4px' :
    '4px';
  const defaultHeight =
    variant === 'circle' ? (width ?? '32px') :
    variant === 'text'   ? '1em' :
    '1rem';

  return (
    <span
      role="presentation"
      aria-hidden="true"
      className={`skeleton ${className ?? ''}`}
      style={{
        display: 'inline-block',
        width:    sizeValue(width ?? '100%'),
        height:   sizeValue(height ?? defaultHeight),
        borderRadius: sizeValue(radius ?? defaultRadius),
        ...style,
      }}
    />
  );
}

function sizeValue(v: string | number): string {
  return typeof v === 'number' ? `${v}px` : v;
}
