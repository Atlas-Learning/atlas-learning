"""Classes d'une école cliente sans annuaire (constat de production du 2026-12-16).

Création par l'admin IT ou le super admin, enseignants et élèves rattachés par e-mail, import CSV
tout-ou-rien, classes de l'annuaire en lecture seule, isolation entre organisations (invariant 7).
"""
from sqlalchemy import select

from src.models.base import Role
from src.models.measurement import Student
from src.models.org import AppUser, Classroom, Membership, Organization, StudentClassroom, TeacherClassroom
from src.models.subject import SubjectArea
from tests.phase_d_fixtures import auth, build, teardown


def _subjects(s):
    for code, hidden in (("MATH", False), ("SCI", False), ("ISL", True)):
        if s.get(SubjectArea, code) is None:
            s.add(SubjectArea(code=code, name_en=code, name_ar=code, hidden=hidden))
    s.commit()


def _new_class(client, ids, who="it", **kw):
    body = {"name": "7A", "grade": 7, "subject": "MATH", **kw}
    return client.post(f"/admin/schools/{ids['a1']}/classes", json=body, headers=auth(ids[who]))


def test_it_admin_creates_class_teacher_and_students():
    client, ids, s = build()
    try:
        _subjects(s)
        r = _new_class(client, ids)
        assert r.status_code == 200, r.text
        c = r.json()
        assert c["source"] == "manual" and c["editable"] and c["grade"] == 7 and c["subject"] == "MATH"
        assert _new_class(client, ids, name="7a").status_code == 409                       # même nom
        assert _new_class(client, ids, name="7B", subject="ISL").status_code == 400         # matière masquée
        assert _new_class(client, ids, name="7C", grade=14).status_code == 400
        # enseignant : compte créé, rôle enseignant dans l'école, lien à la classe
        r = client.post(f"/admin/classes/{c['id']}/teachers", json={"email": "Prof.New@School-A.ae"},
                        headers=auth(ids["it"]))
        assert r.status_code == 200, r.text
        assert [t["email"] for t in r.json()["teachers"]] == ["prof.new@school-a.ae"]
        u = s.execute(select(AppUser).where(AppUser.email == "prof.new@school-a.ae")).scalar_one()
        m = s.execute(select(Membership).where(Membership.user_id == u.id)).scalar_one()
        assert m.role == Role.TEACHER and m.school_id == ids["a1"] and m.organization_id == ids["org_a"]
        assert u.external_ref is None                                    # jamais désactivé par un annuaire
        # élèves : prénom seulement, compte par e-mail, inscription et classe de rattachement
        r = client.post(f"/admin/classes/{c['id']}/students", headers=auth(ids["it"]), json={"students": [
            {"email": "lina@school-a.ae", "first_name": "Lina"}, {"email": "omar@school-a.ae", "first_name": "Omar"}]})
        assert r.status_code == 200, r.text
        assert sorted(x["first_name"] for x in r.json()["students"]) == ["Lina", "Omar"]
        st = s.execute(select(Student).join(AppUser, AppUser.id == Student.user_id)
                       .where(AppUser.email == "lina@school-a.ae")).scalar_one()
        assert st.school_id == ids["a1"] and str(st.classroom_id) == c["id"]
        # doublon dans la même demande : rien n'est écrit
        r = client.post(f"/admin/classes/{c['id']}/students", headers=auth(ids["it"]), json={"students": [
            {"email": "zaid@school-a.ae", "first_name": "Zaid"}, {"email": "ZAID@school-a.ae", "first_name": "Z"}]})
        assert r.status_code == 400
        assert s.execute(select(AppUser).where(AppUser.email == "zaid@school-a.ae")).first() is None
        # retrait de l'élève puis de l'enseignant, puis archivage
        r = client.delete(f"/admin/classes/{c['id']}/students/{st.id}", headers=auth(ids["it"]))
        assert [x["first_name"] for x in r.json()["students"]] == ["Omar"]
        s.expire_all()
        assert s.get(Student, st.id).deleted_at is None and s.get(Student, st.id).classroom_id is None
        r = client.delete(f"/admin/classes/{c['id']}/teachers/{u.id}", headers=auth(ids["it"]))
        assert r.json()["teachers"] == []
        assert client.patch(f"/admin/classes/{c['id']}", json={"name": "7 Alpha"},
                            headers=auth(ids["it"])).json()["name"] == "7 Alpha"
        assert client.delete(f"/admin/classes/{c['id']}", headers=auth(ids["it"])).status_code == 200
        s.expire_all()
        import uuid as _u
        assert s.get(Classroom, _u.UUID(c["id"])).deleted_at is not None
        names = [x["name"] for x in client.get(f"/admin/schools/{ids['a1']}/classes", headers=auth(ids["it"])).json()]
        assert "7 Alpha" not in names
    finally:
        teardown()


def test_roster_classes_are_read_only():
    client, ids, s = build()
    try:
        _subjects(s)
        c = s.get(Classroom, ids["c4a"])
        c.external_ref = "oneroster:class-4a"
        s.commit()
        listed = {x["id"]: x for x in client.get(f"/admin/schools/{ids['a1']}/classes", headers=auth(ids["it"])).json()}
        assert listed[str(ids["c4a"])]["source"] == "roster" and not listed[str(ids["c4a"])]["editable"]
        for call in (lambda: client.patch(f"/admin/classes/{ids['c4a']}", json={"name": "x"}, headers=auth(ids["it"])),
                     lambda: client.post(f"/admin/classes/{ids['c4a']}/teachers", json={"email": "a@b.ae"},
                                         headers=auth(ids["it"])),
                     lambda: client.delete(f"/admin/classes/{ids['c4a']}", headers=auth(ids["it"]))):
            assert call().status_code == 409
    finally:
        teardown()


def test_tenant_isolation_and_roles():
    client, ids, s = build()
    try:
        _subjects(s)
        # admin IT de l'organisation A : l'école B1 n'existe pas pour lui
        assert client.get(f"/admin/schools/{ids['b1']}/classes", headers=auth(ids["it"])).status_code == 404
        assert client.post(f"/admin/schools/{ids['b1']}/classes", json={"name": "X", "grade": 4},
                           headers=auth(ids["it"])).status_code == 404
        b_class = s.execute(select(Classroom).where(Classroom.school_id == ids["b1"])).scalars().first()
        if b_class is not None:
            assert client.post(f"/admin/classes/{b_class.id}/teachers", json={"email": "x@y.ae"},
                               headers=auth(ids["it"])).status_code == 404
        # ni enseignant, ni direction, ni coordinateur
        for who in ("t4a", "ped", "lead", "ga"):
            assert client.get(f"/admin/schools/{ids['a1']}/classes", headers=auth(ids[who])).status_code == 403
        # super admin : toute école cliente
        assert client.get(f"/admin/schools/{ids['b1']}/classes", headers=auth(ids["sup"])).status_code == 200
        assert client.get("/admin/class-schools", headers=auth(ids["sup"])).status_code == 400
        got = client.get(f"/admin/class-schools?organization_id={ids['org_b']}", headers=auth(ids["sup"])).json()
        assert [x["name"] for x in got["schools"]] == ["B1"]
        got = client.get("/admin/class-schools", headers=auth(ids["it"])).json()
        assert sorted(x["name"] for x in got["schools"]) == ["A1", "A2"]
        assert "ISL" not in [x["code"] for x in got["subjects"]] and "MATH" in [x["code"] for x in got["subjects"]]
        # un compte d'une autre organisation cliente n'est pas repris
        c = _new_class(client, ids).json()
        lead_b = s.get(AppUser, ids["lead_b"])
        r = client.post(f"/admin/classes/{c['id']}/teachers", json={"email": lead_b.email}, headers=auth(ids["it"]))
        assert r.status_code == 409 and r.json()["detail"]["code"] == "other_org"
        r = client.post(f"/admin/classes/{c['id']}/students", headers=auth(ids["it"]),
                        json={"students": [{"email": lead_b.email, "first_name": "B"}]})
        assert r.status_code == 409
    finally:
        teardown()


CSV_OK = """class,grade,subject,role,email,first_name
8A,8,MATH,teacher,amal@school-a.ae,Amal
8A,8,MATH,student,sara@school-a.ae,Sara
8A,8,MATH,student,yousef@school-a.ae,Yousef
8B Science,8,SCI,teacher,amal@school-a.ae,Amal
8B Science,8,SCI,student,sara@school-a.ae,Sara
"""


def test_csv_import_dry_run_then_apply():
    client, ids, s = build()
    try:
        _subjects(s)
        url = f"/admin/schools/{ids['a1']}/classes/import"
        r = client.post(url, json={"csv": CSV_OK, "dry_run": True}, headers=auth(ids["it"])).json()
        assert r["errors"] == [] and r["rows"] == 5 and sorted(r["classes_created"]) == ["8A", "8B Science"]
        assert r["teachers"] == 1 and r["students"] == 2 and r["applied"] is False
        assert s.execute(select(Classroom).where(Classroom.name == "8A")).first() is None   # rien d'écrit
        r = client.post(url, json={"csv": CSV_OK, "dry_run": False}, headers=auth(ids["it"])).json()
        assert r["applied"] is True
        s.expire_all()
        c8a = s.execute(select(Classroom).where(Classroom.name == "8A", Classroom.school_id == ids["a1"])).scalar_one()
        assert c8a.grade == 8 and c8a.subject == "MATH" and c8a.external_ref is None
        sara = s.execute(select(Student).join(AppUser, AppUser.id == Student.user_id)
                         .where(AppUser.email == "sara@school-a.ae")).scalar_one()
        assert len(s.execute(select(StudentClassroom).where(StudentClassroom.student_id == sara.id)).all()) == 2
        amal = s.execute(select(AppUser).where(AppUser.email == "amal@school-a.ae")).scalar_one()
        assert len(s.execute(select(TeacherClassroom).where(TeacherClassroom.user_id == amal.id)).all()) == 2
        # relancer le même fichier : aucune classe en plus, aucun doublon
        r = client.post(url, json={"csv": CSV_OK, "dry_run": False}, headers=auth(ids["it"])).json()
        assert r["classes_created"] == [] and r["applied"] is True
        assert len(s.execute(select(Classroom).where(Classroom.name == "8A")).all()) == 1
    finally:
        teardown()


def test_csv_import_errors_write_nothing():
    client, ids, s = build()
    try:
        _subjects(s)
        bad = ("class;grade;subject;role;email;first_name\n"
               "9A;9;MATH;student;ok@school-a.ae;Ok\n"
               "9A;9;MATH;pupil;x@school-a.ae;X\n"            # rôle inconnu
               "9B;15;MATH;student;y@school-a.ae;Y\n"          # niveau hors limites
               "9C;9;ISL;student;z@school-a.ae;Z\n"            # matière masquée
               "9A;9;MATH;student;not-an-email;W\n")
        r = client.post(f"/admin/schools/{ids['a1']}/classes/import", json={"csv": bad, "dry_run": False},
                        headers=auth(ids["it"])).json()
        assert [e["line"] for e in r["errors"]] == [3, 4, 5, 6] and r["applied"] is False
        assert s.execute(select(AppUser).where(AppUser.email == "ok@school-a.ae")).first() is None
        assert s.execute(select(Classroom).where(Classroom.name == "9A")).first() is None
        r = client.post(f"/admin/schools/{ids['a1']}/classes/import", json={"csv": "name,email\nx,y@z.ae\n"},
                        headers=auth(ids["it"])).json()
        assert r["errors"][0]["error"] == "header"
    finally:
        teardown()
