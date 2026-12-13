"""Matières d'une école ou d'un élève (point 13, après la phase H : maths et sciences coexistent).

Les vues d'école (preuves, pack, département, groupe, vue d'ensemble), la fiche élève et le
message famille portent sur UNE matière à la fois — par défaut les maths — et proposent un
sélecteur quand l'école (ou l'élève) en a plusieurs.
"""
from __future__ import annotations

import uuid
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.measurement import Student
from src.models.org import Classroom, StudentClassroom
from src.models.subject import SubjectArea

DEFAULT = "MATH"


def norm(subject: Optional[str]) -> str:
    return (subject or DEFAULT).strip().upper() or DEFAULT


def _payload(s: Session, codes) -> List[dict]:
    names = {x.code: x for x in s.execute(select(SubjectArea)).scalars()}
    out = []
    for c in sorted(set(codes), key=lambda c: (c != DEFAULT, c)):
        n = names.get(c)
        out.append({"code": c, "name_en": n.name_en if n else c, "name_ar": n.name_ar if n else c})
    return out


def school_subjects(s: Session, school_id: uuid.UUID) -> List[dict]:
    codes = [c or DEFAULT for c in s.execute(select(Classroom.subject).where(
        Classroom.school_id == school_id, Classroom.deleted_at.is_(None))).scalars()]
    return _payload(s, codes or [DEFAULT])


def student_subjects(s: Session, student_id: uuid.UUID) -> List[dict]:
    st = s.get(Student, student_id)
    cls_ids = set(s.execute(select(StudentClassroom.classroom_id).where(
        StudentClassroom.student_id == student_id)).scalars())
    if st is not None and st.classroom_id:
        cls_ids.add(st.classroom_id)
    codes = [c or DEFAULT for c in s.execute(select(Classroom.subject).where(
        Classroom.id.in_(list(cls_ids)), Classroom.deleted_at.is_(None))).scalars()] if cls_ids else []
    return _payload(s, codes or [DEFAULT])
