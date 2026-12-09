"""Experimental multi-region species hints for reviewed roster viewports.

Local palette evidence only, not a species/identity classifier. The face and
lower body must both support the same chromatic family. Decor may still mimic
body colors; white and rock deliberately abstain pending reviewed references.
The calibration cohort contains repeated individuals, not a holdout.
"""
from collections import Counter

CENTERS = (89, 204, 320, 436, 551)
POLICY = 'species-body-evidence-v1-experimental'
# Geometry at the established half-resolution; fixed to the known 5-column UI.
REGIONS = {'face': (-124, -89, 15), 'torso': (-90, -65, 10)}
MIN_PIXELS = {'face': 100, 'torso': 70}
MIN_AREA = {'face': .10, 'torso': .13}
MIN_SHARE = .55
MIN_MARGIN = .16

def body_color(rgb):
    r, g, b = rgb
    # Avoid ambiguous transitions between blue, ice and winged eyes.
    if b >= 100 and b-r >= 35 and g >= r:
        if b-g >= 64 and r <= 145:
            return 'blue'
        if -8 <= b-g <= 46 and g-r >= 20 and g >= 100 and b >= 125:
            return 'ice'
        return None
    if r >= 110 and r-g >= 47 and r-b >= 38 and g < 155 and b < 155:
        return 'red'
    if r >= 155 and g >= 125 and b < 125 and abs(r-g) < 80 and g-b >= 45:
        return 'yellow'
    if 75 <= r < 185 and b >= 105 and b-g >= 32 and r-g >= 24 and b-r >= 4:
        return 'purple'
    if r >= 140 and b >= 100 and r-g >= 40 and r-b >= 2 and b-g >= 12:
        return 'winged'
    return None

def region_evidence(im, x, y, region):
    a, b, w = REGIONS[region]
    crop = im.crop((x-w, y+a, x+w, y+b))
    counts = Counter(c for p in crop.getdata() if (c := body_color(p)) is not None)
    total = sum(counts.values())
    rank = counts.most_common()
    n = rank[0][1] if rank else 0
    second = rank[1][1] if len(rank) > 1 else 0
    share = n/total if total else 0
    margin = (n-second)/total if total else 0
    area = n/(crop.width*crop.height)
    winner = rank[0][0] if (n >= MIN_PIXELS[region] and area >= MIN_AREA[region]
                                and share >= MIN_SHARE and margin >= MIN_MARGIN) else None
    return {'candidate': winner, 'counts': dict(sorted(counts.items())),
            'area': round(area, 4), 'share': round(share, 4), 'margin': round(margin, 4)}

def body_species(im, col, heart_y, *, cell_visible):
    result = {'policy': POLICY, 'status': 'needs_review', 'candidate': None,
              'speciesVerified': False, 'identityVerified': False, 'releaseEligible': False}
    if im.size != (640, 1386) or im.mode != 'RGB':
        return {**result, 'reason': 'unsupported_layout'}
    if not cell_visible or type(col) is not int or not 1 <= col <= 5 or type(heart_y) is not int:
        return {**result, 'reason': 'cell_not_visible'}
    x, y = CENTERS[col-1], round(heart_y/2)
    if y-166 < 326 or y+38 > 1250:
        return {**result, 'reason': 'clipped_body'}
    bands = {k: region_evidence(im, x, y, k) for k in REGIONS}
    face, torso = [bands[k]['candidate'] for k in REGIONS]
    if face is None or torso is None:
        return {**result, 'reason': 'insufficient_independent_body_regions', 'regions': bands}
    if face != torso:
        return {**result, 'reason': 'body_region_disagreement', 'regions': bands}
    return {**result, 'status': 'visual_candidate_for_review', 'candidate': face,
            'reason': None, 'regions': bands}
