import { cx } from "./primitives.jsx"

export function BrandLogo({ className }) {
  return (
    <img
      src="/images/ebidcar-logo.webp"
      alt="Ebidcar"
      width={642}
      height={214}
      className={cx("block h-auto rounded-md", className)}
    />
  )
}
