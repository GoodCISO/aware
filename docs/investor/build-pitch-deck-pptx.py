#!/usr/bin/env python3
"""
Build AWARE-Pitch-Deck.pptx from aware-pitch-deck.html.

Text-only conversion: every slide in the HTML becomes one 16:9 PowerPoint
slide, with the four-beat spine preserved verbatim as a text block. This is a
companion to the PDF, not a pixel-faithful port — the PDF is the master.
"""
import html as htmlmod
import re
import sys
from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.util import Emu, Inches, Pt

# Resolve paths relative to this script, so the builder works from any
# checkout and leaks no host-specific path into the public tree.
HERE = Path(__file__).resolve().parent
SRC = HERE / "aware-pitch-deck.html"
OUT = HERE / "AWARE-Pitch-Deck.pptx"

INK = RGBColor(0x0F, 0x11, 0x15)
BODY = RGBColor(0x37, 0x41, 0x51)
MUTED = RGBColor(0x6B, 0x72, 0x80)
FAINT = RGBColor(0x9A, 0xA1, 0xAC)
ACCENT = RGBColor(0xC8, 0x10, 0x2E)
RULE = RGBColor(0xE3, 0xE5, 0xE9)

W, H = Inches(13.333), Inches(7.5)
ML, MR = Inches(0.75), Inches(0.75)


def strip_tags(s: str) -> str:
    s = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", s)
    s = re.sub(r"(?is)<br\s*/?>", "\n", s)
    s = re.sub(r"(?is)</p>", "\n", s)
    s = re.sub(r"(?is)<[^>]+>", "", s)
    s = htmlmod.unescape(s)
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n\s*\n+", "\n", s)
    return s.strip()


def slide_sections(raw: str):
    body = raw.split("<body>", 1)[1].rsplit("</body>", 1)[0]
    for m in re.finditer(r'<section class="slide([^"]*)"[^>]*>(.*?)</section>', body, re.DOTALL):
        yield m.group(1), m.group(2)


def grab(section: str, cls: str) -> str:
    m = re.search(rf'<div class="{cls}"[^>]*>(.*?)</div>', section, re.DOTALL)
    return strip_tags(m.group(1)) if m else ""


def add_box(slide, left, top, width, height):
    tb = slide.shapes.add_textbox(left, top, width, height)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    return tb, tf


def write_para(tf, text, size, color, bold=False, first=False, space_after=0,
               font="Helvetica Neue", italic=False, space_before=0):
    p = tf.paragraphs[0] if first else tf.add_paragraph()
    p.space_after = Pt(space_after)
    p.space_before = Pt(space_before)
    r = p.add_run()
    r.text = text
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.italic = italic
    r.font.color.rgb = color
    r.font.name = font
    return p


def rule(slide, left, top, width, color=RULE, height_pt=1.0):
    ln = slide.shapes.add_shape(1, left, top, width, Pt(height_pt))
    ln.fill.solid()
    ln.fill.fore_color.rgb = color
    ln.line.fill.background()
    ln.shadow.inherit = False
    return ln


def build():
    raw = SRC.read_text(encoding="utf-8")
    prs = Presentation()
    prs.slide_width, prs.slide_height = W, H
    blank = prs.slide_layouts[6]

    for cls, section in slide_sections(raw):
        slide = prs.slides.add_slide(blank)
        is_cover = "cover" in cls
        top = Inches(0.62) if not is_cover else Inches(1.0)

        # ---- eyebrow ----
        eyebrow = grab(section, "eyebrow")
        if eyebrow:
            tb, tf = add_box(slide, ML, top, W - ML - MR, Inches(0.3))
            write_para(tf, eyebrow.upper(), 10.5, FAINT, bold=True, first=True)

        # ---- cover ----
        if is_cover:
            bar = slide.shapes.add_shape(1, ML, top, Inches(1.0), Pt(4))
            bar.fill.solid()
            bar.fill.fore_color.rgb = ACCENT
            bar.line.fill.background()
            bar.shadow.inherit = False

            tb, tf = add_box(slide, ML, Inches(1.35), W - ML - MR, Inches(1.6))
            write_para(tf, "AWARE", 96, INK, bold=True, first=True)

            tb, tf = add_box(slide, ML, Inches(3.0), Inches(9.6), Inches(1.2))
            write_para(tf, "Autonomous compliance infrastructure for AI agents —", 24, BODY, first=True)
            write_para(tf, "the identity, enforcement and audit layer your agents are missing.", 24, BODY)

            tb, tf = add_box(slide, ML, Inches(4.75), Inches(9.6), Inches(1.4))
            write_para(tf, "Alvin Chang — Founder & CEO, Good CISO · CTO, AWARE", 13, MUTED, first=True)
            write_para(tf, "Apache-2.0 · github.com/GoodCISO/aware · npm @goodciso/aware", 13, MUTED, space_before=6)
            write_para(tf, "October 2026", 13, MUTED, space_before=6)
        else:
            # ---- title ----
            h2 = re.search(r"<h2[^>]*>(.*?)</h2>", section, re.DOTALL)
            y = Inches(1.02)
            if h2:
                title = strip_tags(h2.group(1))
                tb, tf = add_box(slide, ML, y, W - ML - MR, Inches(1.1))
                for i, ln in enumerate(title.split("\n")):
                    write_para(tf, ln, 33, INK, bold=True, first=(i == 0))
                y = Inches(2.02)

            # ---- spine slide ----
            spine = re.search(r'<div class="spine"[^>]*>(.*?)</div>\s*(?:<div class="footnote"|</section>)',
                              section, re.DOTALL)
            if spine:
                paras = [strip_tags(p) for p in
                         re.findall(r"(?is)<p[^>]*>(.*?)</p>", spine.group(1))]
                bar = slide.shapes.add_shape(1, ML, Inches(1.25), Pt(4), Inches(4.7))
                bar.fill.solid()
                bar.fill.fore_color.rgb = ACCENT
                bar.line.fill.background()
                bar.shadow.inherit = False
                tb, tf = add_box(slide, ML + Inches(0.42), Inches(1.3),
                                 W - ML - MR - Inches(0.42), Inches(4.6))
                for i, p in enumerate(paras):
                    for j, ln in enumerate(p.split("\n")):
                        write_para(tf, ln, 21, INK, bold=False,
                                   first=(i == 0 and j == 0), space_after=2)
                    write_para(tf, "", 6, INK, space_after=10)
            else:
                # ---- lede ----
                lede = re.search(r'<p class="lede"[^>]*>(.*?)</p>', section, re.DOTALL)
                if lede:
                    tb, tf = add_box(slide, ML, y, Inches(9.4), Inches(0.8))
                    write_para(tf, strip_tags(lede.group(1)), 15, BODY, first=True)
                    y = Inches(2.72)

                # ---- beats ----
                beats = re.findall(
                    r'(?is)<div class="beat">\s*<div class="idx">(.*?)</div>\s*'
                    r'<div class="body"><p>(.*?)</p></div>\s*</div>', section)
                if beats:
                    yy = y
                    for idx, body in beats:
                        tb, tf = add_box(slide, ML, yy, Inches(0.42), Inches(0.3))
                        write_para(tf, idx.strip(), 11, ACCENT, bold=True, first=True)
                        tb, tf = add_box(slide, ML + Inches(0.52), yy,
                                         W - ML - MR - Inches(0.52), Inches(0.95))
                        write_para(tf, strip_tags(body), 13.5, BODY, first=True)
                        yy = yy + Inches(0.98)
                    y = yy

                # ---- tables ----
                table = re.search(r"(?is)<table[^>]*>(.*?)</table>", section)
                if table:
                    rows = re.findall(
                        r"(?is)<tr[^>]*>(.*?)</tr>", table.group(1))
                    hdr = None
                    yy = y + Inches(0.1)
                    for row in rows:
                        cells = re.findall(r"(?is)<t[hd][^>]*>(.*?)</t[hd]>", row)
                        if not cells:
                            continue
                        vals = [strip_tags(c) for c in cells]
                        if "<th" in row.lower():
                            hdr = vals
                            rule(slide, ML, yy + Inches(0.22), W - ML - MR, INK, 1.2)
                            tb, tf = add_box(slide, ML, yy, W - ML - MR, Inches(0.24))
                            for i, v in enumerate(vals):
                                pass
                            write_para(tf, "   |   ".join(v.upper() for v in vals),
                                       9, FAINT, bold=True, first=True)
                            yy = yy + Inches(0.34)
                            continue
                        tb, tf = add_box(slide, ML, yy, W - ML - MR, Inches(0.42))
                        write_para(tf, "   |   ".join(vals), 11.5, BODY, first=True)
                        rule(slide, ML, yy + Inches(0.36), W - ML - MR, RULE, 0.8)
                        yy = yy + Inches(0.44)
                    y = yy

                # ---- tiers ----
                tiers = re.findall(
                    r'(?is)<div class="tier"><div class="code">(.*?)</div>'
                    r'<div class="name">(.*?)</div><div class="what">(.*?)</div>'
                    r'<div class="always">(.*?)</div></div>', section)
                if tiers:
                    yy = y
                    for code, name, what, always in tiers:
                        tb, tf = add_box(slide, ML, yy, Inches(0.5), Inches(0.3))
                        write_para(tf, code.strip(), 11, ACCENT, bold=True, first=True)
                        tb, tf = add_box(slide, ML + Inches(0.6), yy, Inches(1.7), Inches(0.3))
                        write_para(tf, strip_tags(name), 14, INK, bold=True, first=True)
                        tb, tf = add_box(slide, ML + Inches(2.4), yy,
                                         W - ML - MR - Inches(3.6), Inches(0.3))
                        write_para(tf, strip_tags(what), 12.5, BODY, first=True)
                        tb, tf = add_box(slide, W - MR - Inches(1.0), yy, Inches(1.0), Inches(0.3))
                        write_para(tf, strip_tags(always), 9, FAINT, first=True)
                        rule(slide, ML, yy + Inches(0.32), W - ML - MR, RULE, 0.8)
                        yy = yy + Inches(0.46)
                    y = yy

                # ---- loop ----
                nodes = re.findall(
                    r'(?is)<div class="node">\s*<div class="t">(.*?)</div>'
                    r'\s*<div class="d">(.*?)</div>\s*<div class="s">(.*?)</div>', section)
                if nodes:
                    n = len(nodes)
                    gap = Inches(0.18)
                    bw = (W - ML - MR - gap * (n - 1)) / n
                    yy = y + Inches(0.15)
                    for i, (t, d, s) in enumerate(nodes):
                        x = ML + i * (bw + gap)
                        box = slide.shapes.add_shape(1, x, yy, bw, Inches(1.55))
                        box.fill.solid()
                        box.fill.fore_color.rgb = RGBColor(0xF6, 0xF7, 0xF9)
                        box.line.fill.background()
                        box.shadow.inherit = False
                        tb, tf = add_box(slide, x + Inches(0.12), yy + Inches(0.12),
                                         bw - Inches(0.24), Inches(1.3))
                        write_para(tf, strip_tags(t), 8.5, FAINT, bold=True, first=True)
                        write_para(tf, strip_tags(d), 12, INK, bold=True, space_before=3)
                        write_para(tf, strip_tags(s), 10, MUTED, space_before=3)
                    y = yy + Inches(1.7)

                # ---- metrics ----
                metrics = re.findall(
                    r'(?is)<div class="metric"><div class="n([^"]*)">(.*?)</div>'
                    r'<div class="l">(.*?)</div></div>', section)
                if metrics:
                    yy = y + Inches(0.1)
                    x = ML
                    for cls2, n, lab in metrics:
                        col = ACCENT if "acc" in cls2 else INK
                        tb, tf = add_box(slide, x, yy, Inches(2.0), Inches(0.7))
                        write_para(tf, strip_tags(n), 40, col, bold=True, first=True)
                        tb, tf = add_box(slide, x, yy + Inches(0.72), Inches(1.95), Inches(0.8))
                        write_para(tf, strip_tags(lab), 10, MUTED, first=True)
                        x = x + Inches(2.25)
                    y = yy + Inches(1.7)

                # ---- panels ----
                panels = re.findall(
                    r'(?is)<div class="panel(?: warn| note)?"[^>]*>\s*<h4[^>]*>(.*?)</h4>(.*?)</div>\s*(?=</div>|<div class="foot)',
                    section)
                for h4, body in panels:
                    tb, tf = add_box(slide, ML, y, W - ML - MR, Inches(0.9))
                    write_para(tf, strip_tags(h4).upper(), 9.5, MUTED, bold=True, first=True)
                    write_para(tf, strip_tags(body), 12.5, BODY, space_before=4)
                    y = y + Inches(0.85)

        # ---- footnote ----
        fn = grab(section, "footnote")
        if fn:
            rule(slide, ML, Inches(6.72), W - ML - MR, RULE, 0.8)
            tb, tf = add_box(slide, ML, Inches(6.84), W - ML - MR - Inches(0.5), Inches(0.5))
            write_para(tf, fn, 8, FAINT, first=True)

    prs.save(str(OUT))
    print(f"WROTE {OUT}  slides={len(prs.slides.__iter__.__self__._sldIdLst)}")


if __name__ == "__main__":
    build()
