"""Генератор олівцевих скетчів полів «Канівської монополії».
Кожен малюнок — SVG 120×120, однаковий стиль: графітова лінія, штриховка, ручна нерівність."""
import math, os, sys, json

H = 'url(#h)'      # рідка штриховка
H2 = 'url(#h2)'    # густа штриховка

def gear(cx, cy, ro, ri, n, rot=0):
    pts = []
    for i in range(n):
        a0 = rot + i * 2 * math.pi / n
        da = 2 * math.pi / n
        for f, r in ((0.0, ri), (0.2, ro), (0.5, ro), (0.7, ri)):
            a = a0 + f * da
            pts.append(f'{cx + r*math.cos(a):.1f},{cy + r*math.sin(a):.1f}')
    return f'<polygon points="{" ".join(pts)}" fill="{H}"/><circle cx="{cx}" cy="{cy}" r="{ri*0.4:.1f}"/>'

def hatch_lines(x1, y1, x2, y2, n, dx=6, dy=-6):
    return ''.join(f'<line x1="{x1+i*(x2-x1)/n:.1f}" y1="{y1+i*(y2-y1)/n:.1f}" x2="{x1+i*(x2-x1)/n+dx:.1f}" y2="{y1+i*(y2-y1)/n+dy:.1f}"/>' for i in range(n))

GROUND = '<path d="M14 106 Q60 102 106 106" stroke-width="1.6"/>'

ART = {}

ART[1] = f'''<line x1="30" y1="16" x2="30" y2="106"/><path d="M30 20 L88 34 L30 54 Z" fill="{H}"/>
<path d="M44 84 L98 84 M86 72 L98 84 L86 96"/>{GROUND}'''

ART[2] = f'''<ellipse cx="60" cy="86" rx="46" ry="13"/><ellipse cx="60" cy="84" rx="36" ry="9" stroke-width="1.2"/>
<path d="M24 72 Q30 58 60 56 Q90 58 96 72 Q60 90 24 72 Z" fill="{H}"/>
<ellipse cx="60" cy="68" rx="15" ry="6" fill="{H2}"/>
<path d="M30 70 q4 -4 8 0 q4 -4 8 0 q4 -4 8 0 q4 -4 8 0 q4 -4 8 0 q4 -4 8 0 q4 -4 8 0" stroke-width="1.4"/>
<path d="M50 38 q-6 -8 0 -14 M62 36 q-6 -8 0 -14 M74 38 q-6 -8 0 -14" stroke-width="1.4"/>'''

ART[3] = f'''<rect x="22" y="56" width="76" height="44" rx="3" fill="{H}"/>
<path d="M22 56 Q22 26 60 26 Q98 26 98 56 Z"/><path d="M22 56 L98 56"/>
<path d="M44 26 L44 100 M76 26 L76 100" stroke-width="3.5"/>
<rect x="52" y="52" width="16" height="16" rx="2" fill="#fff"/><circle cx="60" cy="60" r="2.5" fill="#333"/>
<circle cx="102" cy="100" r="6"/><circle cx="14" cy="98" r="5"/><path d="M10 98 h8 M99 100 h6" stroke-width="1"/>'''
ART[18] = ART[3]; ART[34] = ART[3]

ART[4] = f'''<path d="M46 106 L54 52 L72 52 L80 106 Z" fill="{H}"/>
<path d="M50 52 L63 34 L76 52 Z" fill="{H2}"/>
<g transform="translate(63 50)"><g id="bl"><path d="M-3 0 L-3 -44 L9 -44 L9 0 Z M-3 -12 L9 -12 M-3 -24 L9 -24 M-3 -36 L9 -36" /></g>
<use href="#bl" transform="rotate(90)"/><use href="#bl" transform="rotate(180)"/><use href="#bl" transform="rotate(270)"/></g>
<circle cx="63" cy="50" r="4" fill="#fff"/><path d="M58 106 L58 88 Q63 80 68 88 L68 106"/>{GROUND}'''

ART[5] = f'''<path d="M46 40 Q60 28 74 40 Q98 64 92 92 Q60 108 28 92 Q22 64 46 40 Z" fill="{H}"/>
<path d="M46 40 Q60 48 74 40 M48 34 L72 34"/>
<text x="60" y="88" font-size="40" font-family="Arial" font-weight="700" text-anchor="middle" fill="#333" stroke="none">₴</text>
<ellipse cx="102" cy="100" rx="10" ry="4"/><ellipse cx="102" cy="95" rx="10" ry="4"/><ellipse cx="102" cy="90" rx="10" ry="4"/>'''

ART[6] = f'''<path d="M18 80 L102 80 L92 98 L30 98 Z" fill="{H}"/>
<rect x="34" y="62" width="48" height="18"/><rect x="42" y="46" width="30" height="16"/>
<rect x="76" y="30" width="10" height="20" fill="{H2}"/><path d="M74 24 q4 -8 8 0 q4 -8 8 -2" stroke-width="1.4"/>
<path d="M40 70 h6 M52 70 h6 M64 70 h6 M48 54 h6 M60 54 h6" stroke-width="3"/>
<path d="M10 104 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 t16 0" stroke-width="1.6"/>'''

ART[7] = f'''<path d="M30 54 L84 54 Q84 92 57 92 Q30 92 30 54 Z" fill="{H}"/>
<ellipse cx="57" cy="54" rx="27" ry="6"/><path d="M84 62 Q102 62 98 78 Q94 86 82 84" stroke-width="2.4"/>
<ellipse cx="57" cy="98" rx="38" ry="7"/>
<path d="M46 44 q-6 -8 0 -14 M58 42 q-6 -8 0 -16" stroke-width="1.4"/>
<g transform="translate(96 26)" stroke-width="1.6"><path d="M0 -14 V14 M-12 -7 L12 7 M-12 7 L12 -7"/><path d="M-3 -11 L0 -8 L3 -11 M-3 11 L0 8 L3 11" /></g>'''

ART[8] = f'''<g transform="rotate(-8 60 60)"><rect x="30" y="18" width="60" height="82" rx="7" fill="#fff"/>
<rect x="36" y="24" width="48" height="70" rx="4" stroke-width="1.2"/>
<text x="60" y="80" font-size="64" font-family="Georgia,serif" font-weight="700" text-anchor="middle" fill="#333" stroke="none">?</text></g>
<path d="M98 22 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 Z" stroke-width="1.4"/>'''
ART[23] = ART[8]; ART[37] = ART[8]

ART[9] = f'''<path d="M38 36 L82 36 L98 68 L22 68 Z" fill="{H}"/><path d="M22 68 Q60 76 98 68"/>
<path d="M60 74 L60 98"/><ellipse cx="60" cy="102" rx="22" ry="5" fill="{H2}"/>
<path d="M36 78 l-6 8 M60 80 v10 M84 78 l6 8" stroke-width="1.4"/><circle cx="60" cy="72" r="5" fill="#fff"/>'''

ART[10] = f'''<path d="M36 104 L38 46 M42 104 L40 46" /><path d="M34 104 Q38 60 36 46 M44 104 Q40 60 42 46" stroke-width="2"/>
<path d="M36 58 h5 M36 74 h5 M37 88 h4 M37 48 h3" stroke-width="3" />
<path d="M76 104 L78 54 M82 104 L80 54" /><path d="M76 66 h5 M77 82 h4 M77 58 h3" stroke-width="3"/>
<circle cx="38" cy="32" r="14" fill="{H2}"/><circle cx="26" cy="40" r="9" fill="{H}"/><circle cx="50" cy="40" r="9" fill="{H}"/>
<circle cx="79" cy="42" r="13" fill="{H2}"/><circle cx="92" cy="50" r="8" fill="{H}"/><circle cx="68" cy="50" r="8" fill="{H}"/>
<path d="M12 106 q10 -5 20 0 t20 0 t20 0 t20 0" stroke-width="1.6"/>'''

ART[11] = f'''<g stroke-width="1.8"><path d="M14 52 L106 52"/><path d="M14 66 L106 66"/>
<path d="M20 44 v28 M34 44 v28 M48 44 v28 M62 44 v28 M76 44 v28 M90 44 v28 M104 44 v28"/></g>
<path d="M30 82 L38 104 L46 82 Z" fill="{H}"/><path d="M34 82 q-6 -12 -2 -18 M38 82 q0 -16 0 -20 M42 82 q6 -12 2 -18" stroke-width="1.5"/>
<path d="M60 82 L68 104 L76 82 Z" fill="{H}"/><path d="M64 82 q-6 -12 -2 -18 M68 82 q0 -16 0 -20 M72 82 q6 -12 2 -18" stroke-width="1.5"/>
<path d="M90 82 L98 104 L106 82 Z" fill="{H}"/><path d="M94 82 q-6 -12 -2 -18 M98 82 q0 -16 0 -20 M102 82 q6 -12 2 -18" stroke-width="1.5"/>{GROUND}'''

ART[12] = f'''<rect x="20" y="44" width="80" height="56"/><rect x="26" y="20" width="68" height="18" rx="2"/>
<path d="M16 44 L24 30 L96 30 L104 44 Z" fill="{H}"/><path d="M16 44 q6 8 12 0 q6 8 12 0 q6 8 12 0 q6 8 12 0 q6 8 12 0 q6 8 12 0 q6 8 12 0 q6 8 8 0" stroke-width="1.6"/>
<rect x="28" y="56" width="32" height="26" fill="{H2}"/><rect x="68" y="56" width="24" height="44"/><circle cx="72" cy="80" r="1.8" fill="#333"/>
<path d="M32 90 h22 M30 94 l4 6 h16 l4 -6" stroke-width="1.5"/>{GROUND}'''

ART[13] = f'''<path d="M60 14 L38 106 M60 14 L82 106" /><path d="M52 52 L68 52 M47 72 L73 72 M43 90 L77 90 M52 52 L73 72 M68 52 L47 72 M47 72 L77 90 M73 72 L43 90" stroke-width="1.6"/>
<path d="M34 32 L86 32 M44 48 L76 48" /><path d="M34 32 Q10 50 8 70 M86 32 Q110 50 112 70" stroke-width="1.4"/>
<path d="M100 14 L92 36 L100 36 L94 58 L112 30 L103 30 Z" fill="{H}" stroke-width="1.8"/>'''

ART[14] = f'''<rect x="30" y="58" width="60" height="46" fill="{H}" fill-opacity="0.5"/><rect x="30" y="58" width="60" height="46"/>
<path d="M20 62 L60 24 L100 62 Z" fill="{H2}"/><rect x="76" y="26" width="10" height="20" fill="{H}"/>
<path d="M46 104 L46 82 Q54 72 62 82 L62 104"/><rect x="68" y="70" width="14" height="14" fill="#fff"/><path d="M75 70 v14 M68 77 h14" stroke-width="1.2"/>
<path d="M80 20 q4 -8 8 -2 q4 -8 8 -4" stroke-width="1.4"/>{GROUND}'''

ART[15] = f'''<rect x="28" y="40" width="64" height="32" rx="10" fill="{H}"/>
<rect x="18" y="62" width="84" height="26" rx="8" fill="#fff"/><rect x="14" y="54" width="16" height="36" rx="7"/><rect x="90" y="54" width="16" height="36" rx="7"/>
<path d="M60 64 v22" stroke-width="1.4"/><path d="M24 90 v10 M96 90 v10" stroke-width="3"/>
<rect x="34" y="44" width="16" height="16" rx="4" fill="{H2}" transform="rotate(-8 42 52)"/>{GROUND}'''

ART[16] = f'''<rect x="12" y="40" width="96" height="50" rx="9" fill="#fff"/><path d="M12 72 H108 V82 Q108 90 100 90 H20 Q12 90 12 82 Z" fill="{H}"/>
<rect x="20" y="48" width="14" height="14" rx="2"/><rect x="38" y="48" width="14" height="14" rx="2"/><rect x="56" y="48" width="14" height="14" rx="2"/><rect x="76" y="46" width="20" height="40" rx="2" fill="{H2}"/>
<circle cx="34" cy="92" r="10" fill="#fff"/><circle cx="34" cy="92" r="4"/><circle cx="86" cy="92" r="10" fill="#fff"/><circle cx="86" cy="92" r="4"/>
<circle cx="104" cy="78" r="2.5" fill="#333"/>{GROUND}'''

ART[17] = f'''<rect x="30" y="26" width="60" height="78" fill="#fff"/><rect x="30" y="26" width="60" height="78" fill="{H}" fill-opacity="0.35"/>
<g stroke-width="1.6"><rect x="38" y="34" width="12" height="12"/><rect x="58" y="34" width="12" height="12"/><rect x="38" y="52" width="12" height="12"/><rect x="58" y="52" width="12" height="12"/><rect x="76" y="34" width="8" height="12"/><rect x="76" y="52" width="8" height="12"/></g>
<rect x="34" y="14" width="16" height="12"/><text x="42" y="24" font-size="11" font-family="Arial" font-weight="700" text-anchor="middle" fill="#333" stroke="none">H</text>
<path d="M44 104 V80 H76 V104" /><path d="M40 80 L44 72 H76 L80 80 Z" fill="{H2}"/>{GROUND}'''

ART[19] = f'''<path d="M4 106 Q60 6 116 106 Z" fill="{H}" fill-opacity="0.6"/><path d="M4 106 Q60 6 116 106"/>
<rect x="50" y="42" width="20" height="22" fill="#fff"/><path d="M48 42 h4 v-5 h5 v5 h6 v-5 h5 v5 h4" stroke-width="1.6"/>
<path d="M60 36 V20 L74 25 L60 30" fill="{H2}"/><path d="M56 64 V54 Q60 48 64 54 V64" stroke-width="1.4"/>
<path d="M22 96 l5 -12 l5 12 M92 96 l5 -12 l5 12" stroke-width="1.6"/>'''

ART[20] = f'''<rect x="26" y="58" width="68" height="42" fill="#fff"/><g stroke-width="1.6"><path d="M26 66 H94 M26 74 H94 M26 82 H94 M26 90 H94"/></g>
<path d="M18 60 L60 26 L102 60 Z" fill="{H2}"/><rect x="50" y="70" width="20" height="30" fill="{H}"/><rect x="32" y="68" width="14" height="12" fill="#fff"/>
<path d="M10 106 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 t16 0" stroke-width="1.6"/>'''

ART[21] = f'''<circle cx="40" cy="46" r="8" fill="#fff"/><path d="M30 40 Q40 30 50 40 L46 40 Q40 34 34 40 Z" fill="{H2}"/>
<path d="M32 56 Q26 76 34 92 L56 92 L52 70 Q56 58 46 54 Z" fill="{H}"/><path d="M30 92 h30"/>
<path d="M50 62 L106 22" stroke-width="2.2"/><path d="M106 22 V70" stroke-width="1"/><circle cx="106" cy="72" r="3" fill="{H2}"/>
<path d="M10 100 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 t16 0" stroke-width="1.6"/>
<path d="M78 90 Q88 82 98 90 Q88 98 78 90 Z M98 90 L106 84 M98 90 L106 96" fill="{H}" stroke-width="1.6"/><circle cx="84" cy="89" r="1.4" fill="#333"/>'''

ART[22] = f'''<path d="M16 64 L60 64 L60 94 L16 94 Z" fill="{H}"/><path d="M16 64 L34 48 L78 48 L60 64 Z" fill="#fff"/><path d="M60 64 L78 48 L78 78 L60 94 Z" fill="{H2}"/>
<path d="M24 76 q8 -4 16 0" stroke-width="1.4"/>
<path d="M88 36 h12 v6 Q106 48 104 58 V100 H84 V58 Q82 48 88 42 Z" fill="{H}"/><path d="M86 58 H102" /><circle cx="94" cy="76" r="5"/>'''

ART[24] = f'''<ellipse cx="60" cy="60" rx="24" ry="17" fill="{H}" transform="rotate(-20 60 60)"/>
<path d="M40 52 L22 40 L24 66 L40 64 M80 56 L98 44 L98 72 L80 66" fill="{H2}"/>
<path d="M48 46 L56 74 M62 42 L70 72" stroke-width="1.3"/>
<circle cx="92" cy="94" r="10" fill="{H}"/><path d="M92 104 L86 116" /><path d="M86 94 a6 6 0 0 1 12 0" stroke-width="1.2"/>'''

ART[25] = f'''<path d="M32 42 L80 42 L76 100 Q56 106 36 100 Z" fill="{H}" fill-opacity="0.55"/><path d="M32 42 L80 42 L76 100 Q56 106 36 100 Z"/>
<path d="M80 52 Q104 52 102 74 Q100 88 78 86" stroke-width="3"/>
<circle cx="40" cy="36" r="9" fill="#fff"/><circle cx="54" cy="32" r="11" fill="#fff"/><circle cx="68" cy="35" r="9" fill="#fff"/><circle cx="78" cy="38" r="6" fill="#fff"/>
<circle cx="48" cy="62" r="2"/><circle cx="58" cy="76" r="2.4"/><circle cx="66" cy="58" r="1.8"/><circle cx="52" cy="88" r="2"/>
<path d="M92 20 q6 6 0 12 M98 16 q-6 8 0 16" stroke-width="1.2"/>'''

ART[26] = f'''<rect x="14" y="50" width="60" height="26" rx="8" fill="{H}"/><rect x="68" y="34" width="30" height="42" fill="#fff"/><path d="M64 34 H102" stroke-width="3"/>
<rect x="74" y="42" width="16" height="14"/><path d="M20 50 L20 34 L34 34 L38 28 L28 28 L24 34" fill="{H2}"/>
<circle cx="30" cy="84" r="10" fill="#fff"/><circle cx="56" cy="84" r="10" fill="#fff"/><circle cx="86" cy="84" r="8" fill="#fff"/><circle cx="30" cy="84" r="3"/><circle cx="56" cy="84" r="3"/>
<path d="M92 94 H8" /><path d="M24 20 q-8 -8 0 -14 q8 -8 16 -2" stroke-width="1.4"/><path d="M12 108 H110 M20 108 v-4 M40 108 v-4 M60 108 v-4 M80 108 v-4 M100 108 v-4" stroke-width="1.4"/>'''

ART[27] = f'''<path d="M14 104 V62 L34 50 V62 L54 50 V62 L74 50 V62 H94 V104 Z" fill="{H}" fill-opacity="0.5"/><path d="M14 104 V62 L34 50 V62 L54 50 V62 L74 50 V62 H94 V104 Z"/>
<rect x="80" y="26" width="12" height="40" fill="{H2}"/><rect x="98" y="38" width="10" height="28" fill="{H2}" transform="translate(-4 0)"/>
<g stroke-width="1.6"><rect x="22" y="72" width="10" height="10"/><rect x="42" y="72" width="10" height="10"/><rect x="62" y="72" width="10" height="10"/></g><rect x="40" y="90" width="22" height="14" fill="#fff"/>
<path d="M86 22 q4 -8 8 -4 q4 -8 10 -4" stroke-width="1.4"/>{GROUND}'''

ART[28] = f'''{gear(50, 62, 36, 28, 10)}{gear(92, 88, 20, 15, 8, 0.2)}{gear(88, 30, 14, 10, 7, 0.1)}'''

ART[29] = f'''<path d="M12 46 H66 Q82 46 82 60 V68" stroke-width="3.2"/><path d="M12 54 H64 Q74 54 74 62 V68" stroke-width="1"/>
<path d="M74 68 H90" stroke-width="3.2"/><path d="M26 46 V36 M16 36 H36" stroke-width="3"/><ellipse cx="26" cy="32" rx="14" ry="3.5" fill="{H}"/>
<path d="M82 76 Q76 88 82 92 Q90 88 82 76 Z" fill="{H}" stroke-width="1.6"/><path d="M82 98 Q76 108 82 108" stroke-width="1.2"/>
<ellipse cx="82" cy="106" rx="20" ry="4" stroke-width="1.4"/><path d="M96 80 q6 6 0 14" stroke-width="1.4"/>'''

ART[30] = f'''<rect x="12" y="76" width="96" height="10" fill="{H2}"/><rect x="72" y="46" width="32" height="32" rx="4" fill="#fff"/><rect x="82" y="52" width="16" height="12"/>
<ellipse cx="42" cy="56" rx="30" ry="20" fill="{H}" transform="rotate(-14 42 56)"/>
<path d="M18 52 q14 -10 30 -12 M16 62 q18 -8 38 -8 M24 72 q16 -6 32 -4" stroke-width="1.3"/>
<circle cx="30" cy="92" r="10" fill="#fff"/><circle cx="30" cy="92" r="3.5"/><circle cx="84" cy="92" r="10" fill="#fff"/><circle cx="84" cy="92" r="3.5"/><circle cx="102" cy="92" r="8" fill="#fff"/>
<path d="M14 106 H112" stroke-width="1.4"/>'''

ART[31] = f'''<path d="M26 108 Q26 82 60 82 Q94 82 94 108 Z" fill="{H}"/><path d="M40 84 L60 96 L80 84" stroke-width="1.6"/>
<circle cx="60" cy="54" r="22" fill="#fff"/>
<path d="M36 52 Q34 24 60 24 Q86 24 84 52 Q80 38 60 38 Q40 38 36 52 Z" fill="{H2}"/><path d="M38 62 Q40 84 60 84 Q80 84 82 62" fill="{H}" fill-opacity="0.35" stroke-width="1.6"/>
<circle cx="52" cy="54" r="2" fill="#333"/><circle cx="68" cy="54" r="2" fill="#333"/><path d="M52 66 Q60 72 68 66" stroke-width="1.8"/>
<circle cx="46" cy="62" r="4" stroke-width="0.8" fill="{H}"/><circle cx="74" cy="62" r="4" stroke-width="0.8" fill="{H}"/>
<circle cx="46" cy="30" r="1.6" fill="#333"/><circle cx="58" cy="27" r="1.6" fill="#333"/><circle cx="70" cy="28" r="1.6" fill="#333"/><circle cx="78" cy="36" r="1.6" fill="#333"/><circle cx="40" cy="40" r="1.6" fill="#333"/>'''

ART[32] = f'''<rect x="14" y="62" width="46" height="40" fill="#fff"/><rect x="62" y="62" width="46" height="40" fill="#fff"/><rect x="38" y="24" width="46" height="38" fill="#fff"/>
<rect x="14" y="62" width="46" height="40" fill="{H}" fill-opacity="0.45"/><rect x="38" y="24" width="46" height="38" fill="{H2}" fill-opacity="0.5"/>
<path d="M37 62 V102 M85 62 V102 M61 24 V62" stroke-width="3"/><path d="M14 82 H60 M62 82 H108 M38 43 H84" stroke-width="1.2"/>
<path d="M50 70 l5 5 M52 90 l-4 4" stroke-width="1.2"/>{GROUND}'''

ART[33] = f'''<path d="M10 104 L22 66 L44 52 L68 58 L78 80 L74 104 Z" fill="{H}"/><path d="M22 66 L40 74 L44 52 M40 74 L58 82 L68 58 M58 82 L74 104 M40 74 L30 104" stroke-width="1.5"/>
<path d="M66 104 L76 72 L96 60 L112 74 L108 104 Z" fill="{H2}"/><path d="M76 72 L92 82 L96 60 M92 82 L108 104" stroke-width="1.5"/>
<path d="M92 24 L102 14 M98 28 L110 22 M86 20 L88 8" stroke-width="1.4"/>'''

ART[35] = f'''<path d="M28 14 V106 M40 14 V106" stroke-width="2"/><path d="M28 28 L40 14 M28 42 L40 28 M28 56 L40 42 M28 70 L40 56 M28 84 L40 70 M28 98 L40 84" stroke-width="1.2"/>
<path d="M10 14 H80 M10 14 L28 6 L60 14" /><path d="M74 14 V38" stroke-width="1.2"/><rect x="70" y="38" width="8" height="6" fill="{H}"/>
<rect x="14" y="14" width="8" height="8" fill="{H2}"/>
<rect x="54" y="62" width="48" height="44" fill="#fff"/><path d="M54 76 H102 M54 90 H102 M70 62 V106 M86 62 V106" stroke-width="1.4"/><rect x="54" y="62" width="48" height="44" fill="{H}" fill-opacity="0.35"/>{GROUND}'''

ART[36] = f'''<path d="M10 66 Q30 46 82 50 L108 42 L106 58 Q98 72 52 74 Q22 76 10 66 Z" fill="#fff"/>
<path d="M56 60 L34 96 L52 96 L88 60 Z" fill="{H}"/><path d="M96 50 L104 26 L113 26 L110 52" fill="{H2}"/>
<g fill="#333" stroke="none"><circle cx="30" cy="62" r="1.8"/><circle cx="40" cy="60" r="1.8"/><circle cx="50" cy="60" r="1.8"/><circle cx="60" cy="58" r="1.8"/><circle cx="70" cy="57" r="1.8"/></g>
<path d="M6 92 q6 -8 14 -4 q4 -8 14 -2 q8 -2 10 6 Z" stroke-width="1.3"/><path d="M82 100 q6 -6 12 -2 q4 -6 12 0 q6 0 6 4 Z" stroke-width="1.3"/>'''

ART[38] = f'''<rect x="36" y="18" width="48" height="88" fill="#fff"/><rect x="36" y="18" width="48" height="88" fill="{H}" fill-opacity="0.4"/>
<g stroke-width="1.5">{''.join(f'<rect x="{42+c*14}" y="{26+r*14}" width="8" height="9"/>' for c in range(3) for r in range(5))}</g>
<rect x="12" y="62" width="24" height="44" fill="#fff"/><path d="M12 72 H36 M12 84 H36 M12 96 H36" stroke-width="1.2"/><rect x="84" y="74" width="24" height="32" fill="#fff"/><path d="M84 86 H108 M84 98 H108" stroke-width="1.2"/>
<path d="M60 18 V6" /><rect x="52" y="96" width="16" height="10" fill="{H2}"/>{GROUND}'''

ART[39] = f'''<path d="M28 46 L42 28 L78 28 L92 46 L60 98 Z" fill="{H}"/><path d="M28 46 H92 M42 28 L50 46 L60 28 L70 46 L78 28 M50 46 L60 98 L70 46" stroke-width="1.5"/>
<path d="M98 18 l2 7 l7 2 l-7 2 l-2 7 l-2 -7 l-7 -2 l7 -2 Z M20 24 l1.5 5 l5 1.5 l-5 1.5 l-1.5 5 l-1.5 -5 l-5 -1.5 l5 -1.5 Z" stroke-width="1.3"/>'''

ART[40] = f'''<path d="M20 52 Q30 40 40 54 M16 62 Q28 46 44 62" stroke-width="2"/>
<path d="M24 56 Q22 90 54 94 Q86 92 90 62 Q86 50 66 54 Q46 44 24 56 Z" fill="{H}"/>
<path d="M50 68 Q62 60 76 68 Q70 82 56 80 Q50 76 50 68 Z" stroke-width="1.4"/>
<circle cx="86" cy="40" r="13" fill="#fff"/><path d="M80 28 q2 -8 7 -3 q2 -8 7 -1 q4 -4 4 4" fill="{H2}" stroke-width="1.6"/>
<path d="M98 40 L110 44 L98 48 Z" fill="{H2}"/><path d="M92 50 q-2 8 2 10 q4 -2 0 -10" fill="{H}" stroke-width="1.4"/><circle cx="88" cy="38" r="1.8" fill="#333"/>
<path d="M52 94 V106 M46 106 h12 M68 94 V106 M62 106 h12" stroke-width="2"/><ellipse cx="108" cy="100" rx="6" ry="8"/>'''

def svg(inner: str) -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="360" height="360">
<defs>
<pattern id="h" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><line x1="0" y1="0" x2="0" y2="5" stroke="#555" stroke-width="0.8"/></pattern>
<pattern id="h2" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><line x1="0" y1="0" x2="0" y2="3" stroke="#444" stroke-width="0.9"/></pattern>
<filter id="pencil" x="-5%" y="-5%" width="110%" height="110%">
<feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="4" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G" result="d"/>
<feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="9" result="g"/>
<feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 1.35" result="ga"/>
<feComposite in="d" in2="ga" operator="in"/>
</filter></defs>
<g filter="url(#pencil)" stroke="#2f2f2f" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round">{inner}</g></svg>'''

if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for pos, inner in ART.items():
        open(f'{out}/{pos:02d}.svg', 'w').write(svg(inner))
    print(len(ART), 'svg написано;', sorted(ART))
