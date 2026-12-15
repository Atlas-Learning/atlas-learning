"""Contenus d'emails (bilingue EN/AR). Aucune PII au-delà du lien personnel."""
from __future__ import annotations

from typing import Optional, Tuple

# Habillage commun (maquettes v3, « Les sept gabarits d'e-mails ») : une carte blanche sur fond
# sable, le nom de la marque, un titre, le message, un bouton plein, une note. L'arabe reprend la
# même mise en page de droite à gauche, sous l'anglais. Styles en ligne et polices de repli : les
# messageries ne chargent ni feuille de style ni police. Couleurs = jetons du design system
# (web/design-system/tokens.json : ground, surface, line, ink, ink-muted, action).
_GROUND, _SURFACE, _LINE, _INK, _MUTED, _ACTION = "#f5f3ee", "#ffffff", "#e0dcd3", "#1b1a17", "#5c5852", "#1f3f77"
_TITLE_FONT = "Rubik,'IBM Plex Sans',system-ui,sans-serif"
_TEXT_FONT = "'IBM Plex Sans',system-ui,sans-serif"
_AR_FONT = "'IBM Plex Sans Arabic','IBM Plex Sans',system-ui,sans-serif"


def _button(label: str, link: str) -> str:
    return (f'<p style="margin:16px 0 0"><a href="{link}" style="display:inline-block;padding:13px 24px;'
            f'border-radius:14px;background:{_ACTION};color:#ffffff;font-family:{_TITLE_FONT};font-weight:700;'
            f'text-decoration:none">{label}</a></p>')


def _block(title: str, body: str, cta: Optional[Tuple[str, str]], note: str, rtl: bool = False) -> str:
    """Un bloc de langue : marque, titre, message, bouton, note."""
    font = _AR_FONT if rtl else _TEXT_FONT
    brand = "أطلس للتعلّم" if rtl else "Atlas Learning"
    out = (f'<div dir="{"rtl" if rtl else "ltr"}" style="padding:24px 28px;font-family:{font};color:{_INK};'
           f'font-size:15px;line-height:{"1.85" if rtl else "1.5"}">'
           f'<p style="margin:0 0 12px;font-family:{_AR_FONT if rtl else _TITLE_FONT};font-weight:600;color:{_ACTION}">{brand}</p>'
           f'<h2 style="margin:0 0 12px;font-family:{_AR_FONT if rtl else _TITLE_FONT};font-size:24px;line-height:30px;'
           f'font-weight:700">{title}</h2>{body}')
    if cta:
        out += _button(cta[0], cta[1])
    if note:
        out += f'<p style="margin:16px 0 0;font-size:13px;color:{_MUTED}">{note}</p>'
    return out + "</div>"


def _layout(en: str, ar: Optional[str] = None) -> str:
    """La carte : le bloc anglais, puis le bloc arabe sous un trait."""
    sep = f'<div style="height:1px;background:{_LINE}"></div>' if ar else ""
    return (f'<div style="background:{_GROUND};padding:24px 12px">'
            f'<div style="max-width:560px;margin:0 auto;background:{_SURFACE};border:1px solid {_LINE};'
            f'border-radius:16px;overflow:hidden">{en}{sep}{ar or ""}</div></div>')


def parent_login_email(link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — lien magique d'accès à l'espace de l'enfant."""
    subject = "Atlas Learning — access your child's space / الوصول إلى مساحة طفلك"
    html = _layout(
        _block("Open your child's space",
               "<p style=\"margin:0\">You've been given access to follow your child's learning on Atlas Learning.</p>",
               ("Open my child's space", link),
               "This link signs you in directly. If it expires, request a new one from the parent page."),
        _block("افتح مساحة طفلك",
               '<p style="margin:0">تم منحك صلاحية متابعة تعلّم طفلك على Atlas Learning.</p>',
               ("افتح مساحة طفلي", link),
               "هذا الرابط يسجّل دخولك مباشرة. إذا انتهت صلاحيته، اطلب رابطًا جديدًا من صفحة ولي الأمر.", rtl=True),
    )
    text = f"Access your child's space on Atlas Learning: {link}"
    return subject, html, text


def teacher_link_email(link: str, code: str) -> Tuple[str, str, str]:
    """(subject, html, text) — K3 : lien de connexion de l'enseignant individuel, avec son code à
    6 chiffres pour un autre appareil. Le lien mène à une page qui attend un clic."""
    shown = f"{code[:3]} {code[3:]}"
    box = (f'<p style="margin:16px 0 0;font-size:13px;color:{_MUTED}">%s</p>'
           f'<p dir="ltr" style="margin:6px 0 0;font-family:{_TITLE_FONT};font-size:30px;line-height:36px;'
           f'font-weight:700;letter-spacing:4px;color:{_INK}">{shown}</p>')
    subject = "Your Atlas sign-in link / رابط دخولك إلى أطلس"
    html = _layout(
        _block("Sign in to Atlas",
               '<p style="margin:0">Here is the link you asked for. No password is needed.</p>'
               + box % "On another device? Type this code",
               ("Open Atlas", link),
               "The link and the code work once, for 15 minutes. If you did not ask for them, ignore this message."),
        _block("تسجيل الدخول إلى أطلس",
               '<p style="margin:0">هذا هو الرابط الذي طلبته. لا حاجة إلى كلمة مرور.</p>'
               + box % "على جهاز آخر؟ اكتب هذا الرمز",
               ("افتح أطلس", link),
               "يعمل الرابط والرمز مرة واحدة، لمدة 15 دقيقة. إذا لم تطلبهما، تجاهل هذه الرسالة.", rtl=True),
    )
    text = (f"Sign in to Atlas: {link}\nOn another device, type this code: {shown}\n"
            "The link and the code work once, for 15 minutes. If you did not ask for them, ignore this message.")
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
    html = _layout(
        _block(f"{class_name}: this week's focus",
               f'<p style="margin:0 0 10px">Your weekly summary for <b>{class_name}</b> '
               f"— {n_active} active students, {n_resp} answers in the last {days} days.</p>"
               f'<p style="margin:0 0 10px">{focus_en}</p>'
               f'<p style="margin:0"><b>Emerging gaps this week:</b></p><ul style="margin:6px 0 0">{emerging_en}</ul>',
               ("Open your class", link) if link else None, ""),
        _block(f"{class_name}: تركيز هذا الأسبوع",
               f'<p style="margin:0 0 10px">ملخّصك الأسبوعي لصفّ <b>{class_name}</b> '
               f"— {n_active} طالبًا نشطًا، {n_resp} إجابة خلال {days} أيام.</p>"
               f'<p style="margin:0 0 10px">{focus_ar}</p>'
               f'<p style="margin:0"><b>ثغرات ناشئة هذا الأسبوع:</b></p><ul style="margin:6px 0 0">{emerging_ar}</ul>',
               ("افتح صفّك", link) if link else None, "", rtl=True),
    )
    focus_txt = (f"Priority: {top['root_cause_label_en']} ({top['student_count']} students)"
                 if top else "No priority gap this week.")
    text = (f"Atlas weekly — {class_name}: {n_active} active, {n_resp} answers ({days}d). "
            f"{focus_txt}")
    return subject, html, text


def admin_login_email(link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — lien magique d'accès admin Atlas (équipe éditeur, sans mot de passe)."""
    subject = "Atlas Learning — secure admin sign-in link"
    html = _layout(
        _block("Sign in to the admin console",
               '<p style="margin:0">Use this single-use link to sign in to the Atlas Learning admin console.</p>',
               ("Sign in", link),
               "This link expires shortly and signs in one account only. If you didn't request it, ignore this email."),
    )
    text = f"Sign in to Atlas Learning admin: {link}"
    return subject, html, text


def staff_login_email(link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — lien magique d'accès pour un rôle d'école ou de groupe scolaire
    attribué hors roster (dept_lead, group_admin) quand aucun IdP ne le porte."""
    subject = "Atlas Learning — your sign-in link / رابط الدخول إلى أطلس"
    html = _layout(
        _block("Sign in to Atlas",
               '<p style="margin:0">Use this single-use link to sign in to Atlas Learning.</p>',
               ("Sign in", link),
               "This link expires shortly and signs in one account only. If you didn't request it, ignore this email."),
        _block("تسجيل الدخول إلى أطلس",
               '<p style="margin:0">استخدم هذا الرابط لمرة واحدة لتسجيل الدخول إلى أطلس للتعلّم.</p>',
               ("تسجيل الدخول", link),
               "تنتهي صلاحية هذا الرابط بعد وقت قصير، وهو يسجّل دخول حساب واحد فقط. إذا لم تطلبه، تجاهل هذه الرسالة.", rtl=True),
    )
    text = f"Sign in to Atlas Learning: {link}"
    return subject, html, text


def linguist_login_email(link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — lien magique d'accès à la console linguiste (staff Atlas)."""
    subject = "Atlas Learning — linguist review sign-in link / رابط دخول المراجع اللغوي"
    html = _layout(
        _block("Open the review queue",
               '<p style="margin:0">Use this single-use link to open the Atlas Learning Arabic review console.</p>',
               ("Open the review queue", link),
               "This link expires shortly and signs in one account only. If you didn't request it, ignore this email."),
        _block("افتح قائمة المراجعة",
               '<p style="margin:0">استخدم هذا الرابط لمرة واحدة لفتح لوحة مراجعة المحتوى العربي.</p>',
               ("افتح قائمة المراجعة", link),
               "تنتهي صلاحية هذا الرابط بعد وقت قصير، وهو يسجّل دخول حساب واحد فقط. إذا لم تطلبه، تجاهل هذه الرسالة.", rtl=True),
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
        rows_en.append(f'<li style="margin:0 0 8px"><b>{c["name"]}</b> — {n} action{"s" if n != 1 else ""}. '
                       f'{c.get("because_en") or ""} <a href="{url}" style="color:{_ACTION};font-weight:600">Open the plan →</a></li>')
        rows_ar.append(f'<li style="margin:0 0 8px"><b>{c["name"]}</b> — {n} إجراء. {c.get("because_ar") or ""} '
                       f'<a href="{url}" style="color:{_ACTION};font-weight:600">افتح الخطة ←</a></li>')
        rows_txt.append(f"- {c['name']}: {n} action(s). {url}")
    html = _layout(
        _block("Your plan for the week is ready",
               '<p style="margin:0 0 10px">Your plan for the week is ready: what to re-teach, to whom, and why — in 10 minutes.</p>'
               f'<ul style="margin:0;padding-inline-start:20px">{"".join(rows_en)}</ul>',
               None,
               "Teach the mini-lesson, mark it as taught, run the 5-minute re-check: the proof appears on its own."),
        _block("خطة أسبوعك جاهزة",
               '<p style="margin:0 0 10px">خطة أسبوعك جاهزة: ما الذي تعيد تدريسه، ولمن، ولماذا — في 10 دقائق.</p>'
               f'<ul style="margin:0;padding-inline-start:20px">{"".join(rows_ar)}</ul>',
               None, "", rtl=True),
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
    note_en = "Sent by the school once a month. No grades, no comparisons with other children."
    note_ar = "ترسله المدرسة مرة في الشهر. بلا علامات ولا مقارنة مع أطفال آخرين."
    html = _layout(
        _block(f"Maths update for {child_label} · {month}",
               "<p style=\"margin:0\"><b>Unlocked this month</b></p>" + _list("en") + en_work + en_act,
               ("See the full picture", link), note_en),
        _block(f"تحديث الرياضيات لـ {child_label} · {month}",
               "<p style=\"margin:0\"><b>ما انفتح هذا الشهر</b></p>" + _list("ar") + ar_work + ar_act,
               ("اطّلع على الصورة كاملة", link), note_ar, rtl=True),
    )
    lines = [f"Atlas — maths update for {child_label} ({month})"]
    lines += [f"- unlocked: {u['label_en']}" for u in unlocked]
    if root:
        lines.append(f"Working on now: {root.get('label_en', '')}")
    lines.append(link)
    return subject, html, "\n".join(lines)


def ai_pass_receipt_email(order: dict, link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — K7 : reçu d'un AI Pass. Montant, numéro, fin de validité. Aucune
    donnée de carte (Atlas n'en a pas)."""
    amount = f"{order['currency']} {order['amount_minor'] / 100:.2f}"
    no, credits, until = order["receipt_no"], order["credits"], order["valid_until"]
    vat_en = " VAT included." if order.get("vat_included") else ""
    vat_ar = " شاملة ضريبة القيمة المضافة." if order.get("vat_included") else ""
    subject = f"Your Atlas receipt {no} / إيصالك من أطلس {no}"
    html = _layout(
        _block(f"{credits} AI credits added",
               f'<p style="margin:0">Teacher AI Pass · {credits} AI credits · <span dir="ltr">{amount}</span>.{vat_en}</p>'
               f'<p style="margin:10px 0 0">Receipt <span dir="ltr">{no}</span>. Your credits are valid until '
               f'<span dir="ltr">{until}</span> and are used after your free credits of the month.</p>',
               ("Open the receipt", link),
               "One payment, no subscription: nothing renews by itself. AI Pass credits are not refundable."),
        _block(f"أُضيفت {credits} أرصدة ذكاء اصطناعي",
               f'<p style="margin:0">AI Pass للمعلّم · {credits} رصيد · <span dir="ltr">{amount}</span>.{vat_ar}</p>'
               f'<p style="margin:10px 0 0">الإيصال <span dir="ltr">{no}</span>. أرصدتك صالحة حتى '
               f'<span dir="ltr">{until}</span> وتُستخدم بعد أرصدتك المجانية للشهر.</p>',
               ("افتح الإيصال", link),
               "دفعة واحدة، بلا اشتراك: لا شيء يتجدّد تلقائيًا. أرصدة AI Pass غير قابلة للاسترداد.", rtl=True),
    )
    text = (f"{credits} AI credits added. Teacher AI Pass, {amount}.{vat_en} Receipt {no}. "
            f"Valid until {until}. Open the receipt: {link}\n"
            "One payment, no subscription. AI Pass credits are not refundable.")
    return subject, html, text


def colleague_invite_email(link: str, from_name: str) -> Tuple[str, str, str]:
    """(subject, html, text) — K8 : un enseignant invite un collègue à créer son compte gratuit.
    Un seul message, sans relance ; l'adresse invitée n'est pas gardée par Atlas."""
    who_en = f"{from_name} uses" if from_name else "A colleague uses"
    who_ar = f"{from_name} يستخدم" if from_name else "زميل لك يستخدم"
    subject = "A colleague invites you to Atlas / زميل يدعوك إلى أطلس"
    html = _layout(
        _block("A free class on Atlas",
               f'<p style="margin:0">{who_en} Atlas Learning to see what each student has mastered, skill by skill, '
               "and thought you might like it. One class of up to 100 students, every subject, free.</p>",
               ("Create my free account", link),
               "You received this once, because a colleague typed your address. Atlas does not keep it and will not write again."),
        _block("صف مجاني على أطلس",
               f'<p style="margin:0">{who_ar} أطلس للتعلّم لمعرفة ما أتقنه كل طالب، مهارةً بمهارة، '
               "ورأى أنه قد يفيدك. صف واحد حتى 100 طالب، كل المواد، مجانًا.</p>",
               ("أنشئ حسابي المجاني", link),
               "وصلتك هذه الرسالة مرة واحدة، لأن زميلًا كتب عنوانك. أطلس لا يحتفظ به ولن يراسلك مجددًا.", rtl=True),
    )
    text = (f"{who_en} Atlas Learning and thought you might like it: one class of up to 100 students, every subject, "
            f"free. Create your account: {link}\nYou received this once; Atlas does not keep your address.")
    return subject, html, text


def school_pass_invoice_email(order: dict, school_name: str) -> Tuple[str, str, str]:
    """(subject, html, text) — K9 : facture d'un AI Pass d'école payé par virement. Les crédits
    arrivent quand le virement est reçu. `ATLAS_BANK_DETAILS` : coordonnées bancaires à afficher."""
    import os
    from html import escape
    amount = f"{order['currency']} {order['amount_minor'] / 100:.2f}"
    no, credits, qty = order["invoice_no"], order["credits"], order["quantity"]
    # textes saisis par l'école : jamais interprétés comme du HTML
    order = dict(order, invoice_to=escape(order.get("invoice_to") or ""), tax_no=escape(order.get("tax_no") or ""))
    school_name = escape(school_name or "")
    bank = escape(os.environ.get("ATLAS_BANK_DETAILS", "").strip())
    bank_html = (f'<p style="margin:10px 0 0" dir="ltr">{bank}</p>' if bank
                 else '<p style="margin:10px 0 0">Reply to this message to receive our bank details.</p>')
    tax = f" · TRN {order['tax_no']}" if order.get("tax_no") else ""
    subject = f"Atlas invoice {no} / فاتورة أطلس {no}"
    html = _layout(
        _block(f"Invoice {no}",
               f'<p style="margin:0">{order["invoice_to"]}{tax}</p>'
               f'<p style="margin:10px 0 0">School AI Pass × {qty} · {credits} AI credits for {school_name} · '
               f'<span dir="ltr">{amount}</span></p>' + bank_html,
               None,
               "Quote the invoice number with your transfer. The credits are added to your school as soon as the transfer is received, valid 12 months from that day."),
        _block(f"الفاتورة {no}",
               f'<p style="margin:0">{order["invoice_to"]}{tax}</p>'
               f'<p style="margin:10px 0 0">AI Pass للمدرسة × {qty} · {credits} رصيد لـ {school_name} · '
               f'<span dir="ltr">{amount}</span></p>',
               None,
               "اذكر رقم الفاتورة مع التحويل. تُضاف الأرصدة إلى مدرستك فور استلام التحويل، وتبقى صالحة 12 شهرًا من ذلك اليوم.", rtl=True),
    )
    text = (f"Invoice {no}. {order['invoice_to']}{tax}. School AI Pass x {qty}, {credits} AI credits for {school_name}, {amount}. "
            + (f"Bank details: {bank}. " if bank else "Reply to this message to receive our bank details. ")
            + "Quote the invoice number with your transfer. Credits are added when the transfer is received.")
    return subject, html, text


def credits_moved_email(delta: int, left: int, school_name: str) -> Tuple[str, str, str]:
    """(subject, html, text) — K9 : l'école a ajouté ou retiré des crédits IA à un enseignant."""
    from html import escape
    school_name = escape(school_name or "")
    n = abs(delta)
    if delta > 0:
        en, ar = f"Your school added {n} AI credits", f"أضافت مدرستك {n} رصيدًا"
    else:
        en, ar = f"Your school moved {n} of your AI credits", f"نقلت مدرستك {n} من أرصدتك"
    subject = f"{en} / {ar}"
    html = _layout(
        _block(en, f'<p style="margin:0">{school_name} changed your AI credits. You now have {left}.</p>', None,
               "Your IT team or your school leadership decides how credits are shared. Your history is in Atlas, under AI credits."),
        _block(ar, f'<p style="margin:0">غيّرت {school_name} أرصدتك. لديك الآن {left}.</p>', None,
               "فريق تقنية المعلومات أو إدارة مدرستك يقرّر توزيع الأرصدة. سجلّك في أطلس، ضمن أرصدة الذكاء الاصطناعي.", rtl=True),
    )
    return subject, html, f"{en}. {school_name} changed your AI credits. You now have {left}."


def assistant_assigned_email(title: str, class_name: str, n: int, due_on: Optional[str], client: str, link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — J3 : l'assistant de l'enseignant vient de distribuer des exercices à une
    classe. L'enseignant voit ce qui est parti et peut l'annuler d'un clic."""
    from html import escape
    title, class_name, client = escape(title or ""), escape(class_name or ""), escape(client or "")
    en = f"Assigned to {class_name}: {title}"
    ar = f"أُسند إلى {class_name}: {title}"
    due_en = f" Due on {due_on}." if due_on else ""
    due_ar = f" الموعد النهائي: {due_on}." if due_on else ""
    one = n == 1
    body_en = (f'<p style="margin:0">{client} assigned {n} {"exercise" if one else "exercises"} to {class_name} for you.{due_en}</p>')
    count_ar = "تمرينًا واحدًا" if one else "تمرينين" if n == 2 else f"{n} تمارين" if n <= 10 else f"{n} تمرينًا"
    body_ar = f'<p style="margin:0">أسند {client} {count_ar} إلى {class_name} باسمك.{due_ar}</p>'
    html = _layout(
        _block(en, body_en, ("See it or cancel it", link),
               "You are responsible for what you assign: check the questions and the answers. "
               "To approve in Atlas before anything is assigned, change the setting under Connected assistants."),
        _block(ar, body_ar, ("عرضه أو إلغاؤه", link),
               "أنت مسؤول عمّا تُسنده: راجع الأسئلة والإجابات. "
               "للموافقة داخل أطلس قبل أي إسناد، غيّر الإعداد ضمن المساعدون المتصلون.", rtl=True),
    )
    text = (f"{client} assigned {n} {'exercise' if one else 'exercises'} to {class_name} for you: {title}.{due_en} "
            f"See it or cancel it: {link}")
    return f"{en} / {ar}", html, text


def school_joined_email(school_name: str, group: str, link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — K11 : l'école de l'enseignant individuel a rejoint Atlas. Il peut
    rattacher sa classe ; rien ne change tant qu'il n'a pas choisi."""
    from html import escape
    school_name, group = escape(school_name or ""), escape(group or "")
    subject = f"{school_name} has joined Atlas / انضمّت {school_name} إلى أطلس"
    html = _layout(
        _block("Link your class to your school",
               f'<p style="margin:0">{school_name} now uses Atlas. You can link {group} to it: your history and '
               'exercises come with you.</p><p style="margin:10px 0 0">Nothing changes until you choose.</p>',
               ("See what changes", link),
               f"You receive this because your account uses an e-mail of {school_name}."),
        _block("اربط صفّك بمدرستك",
               f'<p style="margin:0">{school_name} تستخدم أطلس الآن. يمكنك ربط {group} بها: سجلّك وتمارينك ينتقلان معك.</p>'
               '<p style="margin:10px 0 0">لا شيء يتغيّر حتى تختار.</p>',
               ("اطّلع على ما يتغيّر", link),
               f"تصلك هذه الرسالة لأن حسابك يستخدم بريدًا إلكترونيًا لـ {school_name}.", rtl=True),
    )
    text = (f"{school_name} now uses Atlas. You can link {group} to it: your history and exercises come with you. "
            f"Nothing changes until you choose. See what changes: {link}")
    return subject, html, text


def inactivity_warning_email(delete_on: str, link: str) -> Tuple[str, str, str]:
    """(subject, html, text) — Q59 : compte d'enseignant individuel inactif depuis près de 24 mois,
    effacé à la date annoncée sauf nouvelle connexion (conditions, §7 « Durées de conservation »)."""
    from html import escape
    subject = "Atlas Learning — your account will be deleted / سيُحذف حسابك في أطلس"
    html = _layout(
        _block("Your Atlas account will be deleted",
               f'<p style="margin:0">You have not signed in to Atlas Learning for almost two years. As our terms say, '
               f'your account, your classes and your students’ data will be deleted on <b>{escape(delete_on)}</b>. '
               f'To keep them, just sign in before then.</p>',
               ("Sign in to keep my account", link),
               "Nothing else to do. Your receipts are kept, as the law requires."),
        _block("سيُحذف حسابك في أطلس",
               f'<p style="margin:0">لم تسجّل الدخول إلى أطلس للتعلّم منذ قرابة سنتين. وكما تنصّ شروطنا، سيُحذف حسابك '
               f'وصفوفك وبيانات طلابك في <b><span dir="ltr">{escape(delete_on)}</span></b>. للاحتفاظ بها، يكفي أن تسجّل الدخول قبل ذلك.</p>',
               ("سجّل الدخول للاحتفاظ بحسابي", link),
               "لا شيء آخر عليك فعله. تُحفظ إيصالاتك كما يقتضي القانون.", rtl=True),
    )
    text = (f"Your Atlas Learning account will be deleted on {delete_on}. Sign in before then to keep it: {link}\n"
            f"سيُحذف حسابك في أطلس في {delete_on}. سجّل الدخول قبل ذلك للاحتفاظ به: {link}")
    return subject, html, text
