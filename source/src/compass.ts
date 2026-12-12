const rad = Math.PI / 180;
export const kaba = [21.4224779, 39.8251832] as const;
export const norm = (n: number) => ((n % 360) + 360) % 360;
export function qibla(lat: number, lon: number) {
    const phi = lat * rad, k = kaba[0] * rad, delta = (kaba[1] - lon) * rad;
    const x = Math.cos(k) * Math.sin(delta);
    const y = Math.cos(phi) * Math.sin(k) - Math.sin(phi) * Math.cos(k) * Math.cos(delta);
    if (Math.hypot(x, y) < 1e-12) return null;
    return norm(Math.atan2(x, y) / rad);
}
export type CompassEvent = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
export function compassHeading(e: CompassEvent) {
    if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
        return (typeof e.webkitCompassAccuracy === 'number' && e.webkitCompassAccuracy < 0) ? null : norm(e.webkitCompassHeading);
    }
    return (e.absolute || e.type === 'deviceorientationabsolute') && typeof e.alpha === 'number' && Number.isFinite(e.alpha) ? norm(360 - e.alpha) : null;
}
