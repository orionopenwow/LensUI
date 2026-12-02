import { ORB_URL } from "../presence/orb";

/** The Lens logo (docs/brand/lens-logo-small.svg): the same silver lens and nebula as the site's hero,
 *  drawn as vector art so it stays crisp at any size and scale. */
export function LensLogo({ size = 22, className = "" }: { size?: number; className?: string }) {
  return <img className={`lb-logo ${className}`.trim()} src={ORB_URL} width={size} height={size} alt="" aria-hidden draggable={false} />;
}
