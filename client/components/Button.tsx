import { Slot } from '@radix-ui/react-slot'
import { cva } from 'class-variance-authority'
import type { ButtonHTMLAttributes } from 'react'
const button = cva('btn', {
  variants: { variant: { default: '', primary: 'primary', ghost: 'ghost' } },
})
export function Button({
  asChild,
  variant = 'default',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean
  variant?: 'default' | 'primary' | 'ghost'
}) {
  const Component = asChild ? Slot : 'button'
  return <Component className={button({ variant, className })} {...props} />
}
