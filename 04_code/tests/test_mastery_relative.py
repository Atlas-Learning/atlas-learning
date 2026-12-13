"""Q32 (décision du 2026-12-13) : seuil de maîtrise et niveau de départ propres à chaque
compétence — la même règle en maternelle et en 12e."""
from src.engine.service import start_ability
from src.models.base import CompetencyStatus, Subject
from src.models.competency import Competency
from src.models.measurement import StudentCompetencyAbility
from src.restitution import mastery
from tests.phase_d_fixtures import build, teardown


def _comp(s, code, grade, prior):
    c = Competency(code=code, label_en=code, label_ar="س", subject=Subject.MATH, grade=grade,
                   difficulty_prior=prior, status=CompetencyStatus.ACTIVE)
    s.add(c); s.flush()
    return c


def test_threshold_and_start_follow_the_competency():
    client, ids, s = build()
    try:
        kg = _comp(s, "MATH.K.TEST.COUNT", 0, 1100.0)
        g11 = _comp(s, "MATH.G11.TEST.LOG", 11, 2200.0)
        s.commit()
        # départ : la difficulté de la compétence, plus 1500 pour tout le monde
        assert start_ability(s, kg.id) == 1100.0 and start_ability(s, g11.id) == 2200.0
        st = ids["child"]
        # 12e : 2250 brut, mesuré → maîtrisé (au-dessus de sa difficulté) ; 1900 → en cours
        a = StudentCompetencyAbility(student_id=st, competency_id=g11.id, school_id=ids["a1"],
                                     ability_elo=2250.0, confidence=0.8, n_direct=6)
        # maternelle : 1150 brut, mesuré → maîtrisé (l'ancien seuil fixe de 1500 disait « en cours »)
        b = StudentCompetencyAbility(student_id=st, competency_id=kg.id, school_id=ids["a1"],
                                     ability_elo=1150.0, confidence=0.8, n_direct=6)
        s.add_all([a, b]); s.commit()
        assert mastery.state(a, s) == "mastered" and mastery.state(b, s) == "mastered"
        a.ability_elo = 1900.0; s.commit()
        assert mastery.state(a, s) == "progress"
        # jamais mesuré, au point de départ : ni maîtrisé, ni « probablement maîtrisé »
        assert not mastery.is_probably_mastered(mastery.rel(s, g11.id, start_ability(s, g11.id)), 0, 0.0)
    finally:
        teardown()
