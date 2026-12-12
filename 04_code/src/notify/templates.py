"""Contenus d'emails (bilingue EN/AR). Aucune PII au-delà du lien personnel."""
from __future__ import annotations

from typing import Optional, Tuple


def parent_login_email(link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — lien magique d'accès à l'espace de l'enfant."""
    subject = "Atlas Learning — access your child's space / الوصول إلى مساحة طفلك"
    html = (
        f'<div style="font-family:system-ui,sans-serif;line-height:1.5">'
        f"<p>You've been given access to follow your child's learning on Atlas Learning.</p>"
        f'<p><a href="{link}">Open my child\'s space →</a></p>'
        f'<p style="color:#888;font-size:13px">This link signs you in directly. '
        f"If it expires, request a new one from the parent page.</p>"
        f'<hr><p dir="rtl">تم منحك صلاحية متابعة تعلّم طفلك على Atlas Learning.</p>'
        f'<p dir="rtl"><a href="{link}">افتح مساحة طفلي ←</a></p>'
        f"</div>"
    )
    text = f"Access your child's space on Atlas Learning: {link}"
    return subject, html, text


def teacher_digest_email(class_name: str, digest: dict, link: Optional[str] = None) -> Tuple[str, str, str]:
    """(subject, html, text) — digest HEBDOMADAIRE enseignant (Mouvement 01).

    Cadence enseignant, jamais boucle élève : un résumé scannable de la semaine + LA priorité.
    `digest` = sortie de views_service.class_digest. Aucune PII élève (agrégats seulement).
    """
    top = digest.get("top_priority")
    emerging = digest.get("emerging_gaps", [])
    n_active = digest.get("n_active_students", 0)
    n_resp = digest.get("n_responses", 0)
    days = digest.get("window_days", 7)

    subject = f"Atlas — {class_name}: this week's focus / تركيز هذا الأسبوع"
    focus_en = (f"Priority: <b>{top['root_cause_label_en']}</b> "
                f"({top['student_count']} students)" if top else "No priority gap this week — nice.")
    focus_ar = (f"الأولوية: <b>{top['root_cause_label_ar']}</b> "
                f"({top['student_count']} طلاب)" if top else "لا ثغرة ذات أولوية هذا الأسبوع.")
    emerging_en = "".join(f"<li>{g['root_cause_label_en']} — {g['student_count']} students</li>"
                          for g in emerging) or "<li>None new this week.</li>"
    emerging_ar = "".join(f"<li>{g['root_cause_label_ar']} — {g['student_count']} طلاب</li>"
                          for g in emerging) or "<li>لا جديد هذا الأسبوع.</li>"
    cta = f'<p><a href="{link}">Open your class →</a></p>' if link else ""

    html = (
        f'<div style="font-family:system-ui,sans-serif;line-height:1.5">'
        f"<p>Your weekly summary for <b>{class_name}</b> "
        f"— {n_active} active students, {n_resp} answers in the last {days} days.</p>"
        f"<p>{focus_en}</p>"
        f"<p><b>Emerging gaps this week:</b></p><ul>{emerging_en}</ul>{cta}"
        f'<hr><div dir="rtl"><p>ملخّصك الأسبوعي لصفّ <b>{class_name}</b> '
        f"— {n_active} طالبًا نشطًا، {n_resp} إجابة خلال {days} أيام.</p>"
        f"<p>{focus_ar}</p><p><b>ثغرات ناشئة هذا الأسبوع:</b></p><ul>{emerging_ar}</ul></div>"
        f"</div>"
    )
    focus_txt = (f"Priority: {top['root_cause_label_en']} ({top['student_count']} students)"
                 if top else "No priority gap this week.")
    text = (f"Atlas weekly — {class_name}: {n_active} active, {n_resp} answers ({days}d). "
            f"{focus_txt}")
    return subject, html, text


def admin_login_email(link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — lien magique d'accès admin Atlas (équipe éditeur, sans mot de passe)."""
    subject = "Atlas Learning — secure admin sign-in link"
    html = (
        f'<div style="font-family:system-ui,sans-serif;line-height:1.5">'
        f"<p>Use this single-use link to sign in to the Atlas Learning admin console.</p>"
        f'<p><a href="{link}">Sign in →</a></p>'
        f'<p style="color:#888;font-size:13px">This link expires shortly and signs in one '
        f"account only. If you didn't request it, ignore this email.</p></div>"
    )
    text = f"Sign in to Atlas Learning admin: {link}"
    return subject, html, text


def staff_login_email(link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — lien magique d'accès pour un rôle d'école ou de groupe scolaire
    attribué hors roster (dept_lead, group_admin) quand aucun IdP ne le porte."""
    subject = "Atlas Learning — your sign-in link / رابط الدخول إلى أطلس"
    html = (
        f'<div style="font-family:system-ui,sans-serif;line-height:1.5">'
        f"<p>Use this single-use link to sign in to Atlas Learning.</p>"
        f'<p><a href="{link}">Sign in →</a></p>'
        f'<p style="color:#888;font-size:13px">This link expires shortly and signs in one '
        f"account only. If you didn't request it, ignore this email.</p>"
        f'<hr><p dir="rtl">استخدم هذا الرابط لمرة واحدة لتسجيل الدخول إلى أطلس للتعلّم.</p>'
        f'<p dir="rtl"><a href="{link}">تسجيل الدخول ←</a></p></div>'
    )
    text = f"Sign in to Atlas Learning: {link}"
    return subject, html, text


def linguist_login_email(link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — lien magique d'accès à la console linguiste (staff Atlas)."""
    subject = "Atlas Learning — linguist review sign-in link / رابط دخول المراجع اللغوي"
    html = (
        f'<div style="font-family:system-ui,sans-serif;line-height:1.5">'
        f"<p>Use this single-use link to open the Atlas Learning Arabic review console.</p>"
        f'<p><a href="{link}">Open the review queue →</a></p>'
        f'<p style="color:#888;font-size:13px">This link expires shortly and signs in one '
        f"account only. If you didn't request it, ignore this email.</p>"
        f'<hr><p dir="rtl">استخدم هذا الرابط لمرة واحدة لفتح لوحة مراجعة المحتوى العربي.</p>'
        f'<p dir="rtl"><a href="{link}">افتح قائمة المراجعة ←</a></p></div>'
    )
    text = f"Sign in to Atlas Learning linguist console: {link}"
    return subject, html, text


def weekly_plan_email(classes: list, web_base: str) -> Tuple[str, str, str]:
    """(subject, html, text) — « votre plan est prêt » (refonte B6, écran E1 par e-mail).

    `classes` : [{name, classroom_id, n_actions, because_en, because_ar}] — une ligne par classe
    de l'enseignant qui a un plan actif. Aucune PII élève : des comptes et la phrase « parce
    que » de la première action. Bilingue EN / AR, chiffres 0-9."""
    subject = "Atlas — your plan for the week is ready / خطة أسبوعك جاهزة"
    rows_en, rows_ar, rows_txt = [], [], []
    for c in classes:
        url = f"{web_base}/teacher/{c['classroom_id']}/week"
        n = c.get("n_actions", 0)
        rows_en.append(f'<li><b>{c["name"]}</b> — {n} action{"s" if n != 1 else ""}. '
                       f'{c.get("because_en") or ""} <a href="{url}">Open the plan →</a></li>')
        rows_ar.append(f'<li><b>{c["name"]}</b> — {n} إجراء. {c.get("because_ar") or ""} '
                       f'<a href="{url}">افتح الخطة ←</a></li>')
        rows_txt.append(f"- {c['name']}: {n} action(s). {url}")
    html = (
        '<div style="font-family:system-ui,sans-serif;line-height:1.5">'
        "<p>Your plan for the week is ready: what to re-teach, to whom, and why — in 10 minutes.</p>"
        f"<ul>{''.join(rows_en)}</ul>"
        '<p style="color:#888;font-size:13px">Teach the mini-lesson, mark it as taught, run the '
        "5-minute re-check: the proof appears on its own.</p>"
        '<hr><div dir="rtl"><p>خطة أسبوعك جاهزة: ما الذي تعيد تدريسه، ولمن، ولماذا — في 10 دقائق.</p>'
        f"<ul>{''.join(rows_ar)}</ul></div></div>"
    )
    text = "Atlas — your plan for the week is ready.\n" + "\n".join(rows_txt)
    return subject, html, text


def family_update_email(summary: dict, child_label: str, link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — message famille mensuel (refonte D4, écran P1 par e-mail).

    `summary` = `family_service.family_summary(...)`. Sans note, sans comparaison, sans
    classement ; une activité de 5 minutes sans la réponse. Bilingue EN / AR, chiffres 0-9.
    Aucune autre PII que l'étiquette de l'enfant déjà connue du parent."""
    month = summary.get("month", "")
    subject = f"Atlas — {child_label}: next step in maths ({month}) / الخطوة التالية في الرياضيات"
    unlocked = summary.get("unlocked_this_month") or []
    w = summary.get("working_on") or {}
    root = w.get("root_cause") or {}
    act = w.get("home_activity") or {}

    def _list(lang: str) -> str:
        if not unlocked:
            return ("<p>Nothing new unlocked this month: that is normal, some steps take longer.</p>" if lang == "en"
                    else "<p>لا جديد هذا الشهر: هذا طبيعي، فبعض الخطوات تأخذ وقتًا أطول.</p>")
        key = "label_en" if lang == "en" else "label_ar"
        return "<ul>" + "".join(f"<li>{u[key]}</li>" for u in unlocked) + "</ul>"

    en_work = ar_work = en_act = ar_act = ""
    if root:
        en_work = f"<p><b>Working on now:</b> {root.get('label_en', '')}.</p>"
        ar_work = f"<p><b>يعمل الآن على:</b> {root.get('label_ar', '')}.</p>"
        if w.get("in_class_this_week"):
            en_work += "<p>The teacher is working on it in class this week.</p>"
            ar_work += "<p>يعمل المعلّم عليها في الصف هذا الأسبوع.</p>"
    if act.get("example_en") or act.get("example_ar"):
        en_act = f"<p><b>5 minutes at home:</b> try this together, without looking for a mark: {act.get('example_en') or ''}</p>"
        ar_act = f"<p><b>5 دقائق في المنزل:</b> جرّباها معًا، دون البحث عن علامة: {act.get('example_ar') or act.get('example_en') or ''}</p>"
    html = (
        '<div style="font-family:system-ui,sans-serif;line-height:1.5">'
        f"<p>Maths update for <b>{child_label}</b> · {month}</p>"
        "<p><b>Unlocked this month</b></p>" + _list("en") + en_work + en_act +
        f'<p><a href="{link}">See the full picture →</a></p>'
        '<p style="color:#888;font-size:13px">Sent by the school once a month. No grades, no comparisons with other children.</p>'
        '<hr><div dir="rtl">'
        f"<p>تحديث الرياضيات لـ <b>{child_label}</b> · {month}</p>"
        "<p><b>ما انفتح هذا الشهر</b></p>" + _list("ar") + ar_work + ar_act +
        f'<p><a href="{link}">اطّلع على الصورة كاملة ←</a></p>'
        '<p style="color:#888;font-size:13px">ترسله المدرسة مرة في الشهر. بلا علامات ولا مقارنة مع أطفال آخرين.</p>'
        "</div></div>"
    )
    lines = [f"Atlas — maths update for {child_label} ({month})"]
    lines += [f"- unlocked: {u['label_en']}" for u in unlocked]
    if root:
        lines.append(f"Working on now: {root.get('label_en', '')}")
    lines.append(link)
    return subject, html, "\n".join(lines)
