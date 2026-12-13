"""Phase I, I2 : figures générées par le code (barre, disque, droite graduée, horloge…)."""
import json
from pathlib import Path

from src.items import arabic_deterministic, deterministic, figure_gen, figures, math_calcs, subject_bank

ROOT = Path(__file__).resolve().parents[1]


def test_every_kind_renders_safe_svg_with_alt_in_both_languages():
    kinds = set()
    for sp in figure_gen.all_examples():
        en, ar = figure_gen.figure_pair(sp)
        kinds.add(sp["kind"])
        assert en["svg"] == ar["svg"], "même image en anglais et en arabe"
        assert figures.sanitize_svg(en["svg"]) == en["svg"], "le nettoyeur ne retire rien"
        assert "<script" not in en["svg"] and "href" not in en["svg"]
        assert en["alt"] and ar["alt"] and en["alt"] != ar["alt"]
        assert "?" not in en["alt"] and "?" not in ar["alt"], "valeur demandée lue en mots"
    assert kinds == set(figure_gen.KINDS)


def test_figure_is_built_from_the_answer_numbers():
    f = figure_gen.render(figure_gen.spec("fraction_bar", a=3, b=8))
    assert f["svg"].count("<rect") == 8
    assert f["svg"].count(figure_gen.FILL) == 3
    line = figure_gen.render(figure_gen.spec("number_line", b=5, mark=2))["svg"]
    assert line.count("<line") == 1 + 6


def test_fraction_visual_questions_get_their_model_back_in_both_languages():
    items = deterministic.generate_for("MATH.G2.NS.NAME_FRACTION_VISUAL")
    assert all(it.get("figure") for it in items)
    for it in items:
        a, b = it["figure"]["spec"]["a"], it["figure"]["spec"]["b"]
        assert it["answer"] == f"{a}/{b}"
        ar = arabic_deterministic.render_arabic(it)
        assert ar and ar["figure"]["svg"] == it["figure"]["svg"]
        assert "شريط" in ar["figure"]["alt"]
    assert all(it.get("figure") for it in deterministic.generate_for("MATH.G3.NF.EQUIVALENCE_VISUAL"))
    assert all(it["figure"]["spec"]["kind"] == "number_line"
               for it in deterministic.generate_for("MATH.G3.NF.NUMBER_LINE_PLACE"))


def test_bank_figures_do_not_change_the_questions():
    """La figure ne consomme pas le générateur aléatoire : mêmes énoncés qu'avant."""
    import random
    rows = math_calcs.CALCS["pythagoras"](6, random.Random("x"))
    for row in rows:
        assert len(row) == 4 and row[3]["kind"] == "right_triangle"
    bank = json.loads((ROOT / "data/subjects/MATH.json").read_text())
    items = subject_bank.generate(bank)
    assert len(items) == 775  # 772 + 3 questions (MATH.G1.GEO.SHAPES2D, banques K-12)
    with_fig = [i for i in items if i.content_en.get("figure")]
    assert len(with_fig) >= 40
    for i in with_fig:
        assert i.content_ar["figure"]["svg"] == i.content_en["figure"]["svg"]
        assert i.content_ar["figure"]["alt"] != i.content_en["figure"]["alt"]
