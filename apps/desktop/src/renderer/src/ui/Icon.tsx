interface IconProps {
  name: string
  className?: string
  size?: number
}

export function Icon({ name, className = 'icon', size }: IconProps) {
  return (
    <svg
      className={className}
      aria-hidden="true"
      width={size}
      height={size}
    >
      <use href={`#i-${name}`} />
    </svg>
  )
}