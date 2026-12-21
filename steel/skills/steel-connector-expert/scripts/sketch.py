"""
sketch.py - dimensioned SVG sketch of a flat plate with holes, slots and weld lines,
for connection reports (concept sketch, not a shop drawing).

Usage (python):
    from sketch import plate_svg
    svg = plate_svg(outline=[(0,0),(100,0),(100,220),(0,220)],
                    holes=[(50,40,22),(50,110,22),(50,180,22)],
                    welds=[((0,0),(0,220))], title="PL10 S275 - fin plate")
    open("fin.svg","w").write(svg)
CLI demo: python sketch.py out.svg
"""
from __future__ import annotations
import sys


def plate_svg(outline, holes=(), slots=(), welds=(), title="", scale=None, margin=60, dims=True):
    xs = [p[0] for p in outline]
    ys = [p[1] for p in outline]
    W, H = max(xs) - min(xs), max(ys) - min(ys)
    scale = scale or min(500 / max(W, 1), 600 / max(H, 1))
    x0, y0 = min(xs), min(ys)
    SW = W * scale + 2 * margin
    SH = H * scale + 2 * margin + 30

    def T(p):  # flip y for drawing (y up in model)
        return (margin + (p[0] - x0) * scale, margin + 30 + (H - (p[1] - y0)) * scale)

    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{SW:.0f}" height="{SH:.0f}" '
           f'viewBox="0 0 {SW:.0f} {SH:.0f}" font-family="Arial" font-size="11">',
           '<rect width="100%" height="100%" fill="white"/>']
    if title:
        out.append(f'<text x="{SW/2:.0f}" y="20" text-anchor="middle" font-size="13" font-weight="bold">{title}</text>')
    pts = " ".join(f"{T(p)[0]:.1f},{T(p)[1]:.1f}" for p in outline)
    out.append(f'<polygon points="{pts}" fill="#e8edf3" stroke="#1d3557" stroke-width="1.6"/>')
    for (a, b) in welds:
        A, B = T(a), T(b)
        out.append(f'<line x1="{A[0]:.1f}" y1="{A[1]:.1f}" x2="{B[0]:.1f}" y2="{B[1]:.1f}" '
                   f'stroke="#c1121f" stroke-width="5" stroke-dasharray="2,3"/>')
    for (x, y, d0) in holes:
        P = T((x, y))
        out.append(f'<circle cx="{P[0]:.1f}" cy="{P[1]:.1f}" r="{d0/2*scale:.1f}" fill="white" stroke="#1d3557" stroke-width="1.2"/>')
        out.append(f'<path d="M{P[0]-4:.1f},{P[1]:.1f}h8M{P[0]:.1f},{P[1]-4:.1f}v8" stroke="#555" stroke-width="0.6"/>')
    for (x, y, w, L, horizontal) in slots:
        P = T((x, y))
        rw, rl = w / 2 * scale, L / 2 * scale
        if horizontal:
            out.append(f'<rect x="{P[0]-rl:.1f}" y="{P[1]-rw:.1f}" width="{2*rl:.1f}" height="{2*rw:.1f}" rx="{rw:.1f}" fill="white" stroke="#1d3557"/>')
        else:
            out.append(f'<rect x="{P[0]-rw:.1f}" y="{P[1]-rl:.1f}" width="{2*rw:.1f}" height="{2*rl:.1f}" rx="{rw:.1f}" fill="white" stroke="#1d3557"/>')
    if dims:
        # overall dims
        a, b = T((x0, y0)), T((x0 + W, y0))
        yb = a[1] + 25
        out.append(f'<line x1="{a[0]:.1f}" y1="{yb:.1f}" x2="{b[0]:.1f}" y2="{yb:.1f}" stroke="#333" marker-start="url(#m)" marker-end="url(#m)"/>')
        out.append(f'<text x="{(a[0]+b[0])/2:.1f}" y="{yb+14:.1f}" text-anchor="middle">{W:g}</text>')
        c = T((x0, y0 + H))
        xl = a[0] - 25
        out.append(f'<line x1="{xl:.1f}" y1="{a[1]:.1f}" x2="{xl:.1f}" y2="{c[1]:.1f}" stroke="#333" marker-start="url(#m)" marker-end="url(#m)"/>')
        out.append(f'<text x="{xl-6:.1f}" y="{(a[1]+c[1])/2:.1f}" text-anchor="end">{H:g}</text>')
        # hole chain (vertical) on right
        if holes:
            hy = sorted({h[1] for h in holes})
            chain = [y0] + hy + [y0 + H]
            xr = T((x0 + W, y0))[0] + 20
            for i in range(len(chain) - 1):
                p, q = T((x0 + W, chain[i])), T((x0 + W, chain[i + 1]))
                out.append(f'<line x1="{xr:.1f}" y1="{p[1]:.1f}" x2="{xr:.1f}" y2="{q[1]:.1f}" stroke="#666" stroke-width="0.8"/>')
                out.append(f'<text x="{xr+4:.1f}" y="{(p[1]+q[1])/2+4:.1f}">{chain[i+1]-chain[i]:g}</text>')
            hx = sorted({h[0] for h in holes})
            chainx = [x0] + hx + [x0 + W]
            yt = T((x0, y0 + H))[1] - 12
            for i in range(len(chainx) - 1):
                p, q = T((chainx[i], y0 + H)), T((chainx[i + 1], y0 + H))
                out.append(f'<text x="{(p[0]+q[0])/2:.1f}" y="{yt:.1f}" text-anchor="middle" fill="#444">{chainx[i+1]-chainx[i]:g}</text>')
            out.append(f'<text x="{margin}" y="{SH-6:.0f}" fill="#333">holes Ø{holes[0][2]:g} x{len(holes)}'
                       + ('  |  weld lines shown red dashed' if welds else '') + '</text>')
    out.insert(2, '<defs><marker id="m" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">'
                  '<path d="M0,3 L3,0 L6,3 L3,6 z" fill="#333"/></marker></defs>')
    out.append("</svg>")
    return "\n".join(out)


if __name__ == "__main__":
    svg = plate_svg([(0, 0), (100, 0), (100, 220), (0, 220)],
                    holes=[(60, 40, 22), (60, 110, 22), (60, 180, 22)],
                    welds=[((0, 0), (0, 220))], title="PL10 S275 fin plate (concept)")
    path = sys.argv[1] if len(sys.argv) > 1 else "plate_demo.svg"
    open(path, "w", encoding="utf-8").write(svg)
    print("written", path)
