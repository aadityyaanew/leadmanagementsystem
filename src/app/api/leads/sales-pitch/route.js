import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDbPool, initDatabase } from "@/lib/db";
import { SESSION_COOKIE, parseSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function getSession(request) {
  let cookieVal = request?.cookies?.get?.(SESSION_COOKIE)?.value;
  if (!cookieVal) {
    try {
      const store = await cookies();
      cookieVal = store.get(SESSION_COOKIE)?.value;
    } catch {}
  }
  return parseSessionCookie(cookieVal);
}

function buildProbingQuestions({ leadName, profile, goal, budget, timeline, concern, course, university }) {
  const safeName = leadName || "you";
  const questions = [];

  if (!profile) {
    questions.push(`"To suggest the best fit, are you currently a working professional, student, job seeker, or running your own business?"`);
  } else if (profile === "Working Professional") {
    questions.push(`"What is your current role/industry, and how many hours a week can you comfortably dedicate alongside work?"`);
  } else if (profile === "Job Seeker") {
    questions.push(`"Which job role or industry are you targeting, and what qualification gap do you feel is holding back interviews?"`);
  } else if (profile === "Self-Employed / Business Owner") {
    questions.push(`"Are you looking to build stronger management skills for your business, or also gain a formal degree credential?"`);
  } else if (profile === "Student / Fresher") {
    questions.push(`"What is your last completed qualification and stream, and are you planning to work while studying?"`);
  }

  if (!goal) {
    questions.push(`"What is the main outcome ${safeName} wants from ${course || "this degree"} — a promotion, career switch, degree completion, or higher studies?"`);
  }
  if (!timeline) {
    questions.push(`"Are you looking to enroll in the current intake, or planning for the next batch?"`);
  }
  if (!budget) {
    questions.push(`"Would you prefer a flexible monthly No-Cost EMI plan or semester-wise fee payment?"`);
  }
  if (!concern) {
    questions.push(`"What is the #1 thing you want clarity on before finalizing ${university || "the university"} — fees, degree validity, exams, or placements?"`);
  }
  questions.push(`"Besides yourself, will anyone else (family/manager) be involved in finalizing your admission decision?"`);

  return questions;
}

function isMastersCourse(courseName = "") {
  const c = String(courseName || "").toLowerCase();
  return /\b(mba|mca|m\.?\s?com|m\.?\s?sc|m\.?\s?a|m\.?\s?tech|pgdm|pg|post\s?grad|master)/i.test(c);
}

function buildQualificationProbing({ isMasters, twelfthBoard, twelfthMarks, gradUniversity, gradMarks }) {
  const qs = [];
  if (isMasters) {
    if (!twelfthBoard || !twelfthMarks) {
      qs.push(`"For eligibility verification, which 12th board did you pass from and what was your approximate percentage?"`);
    }
    if (!gradUniversity || !gradMarks) {
      qs.push(`"Which university did you complete your graduation from, and what was your final percentage/CGPA?"`);
    }
  } else {
    if (!twelfthBoard || !twelfthMarks) {
      qs.push(`"To check your UG eligibility, which 12th board did you complete from (CBSE/ICSE/State/NIOS) and what was your percentage?"`);
    }
  }
  return qs;
}

function buildEligibilityNote({ isMasters, twelfthBoard, twelfthMarks, gradUniversity, gradMarks, language }) {
  const m12 = Number(twelfthMarks);
  const mGrad = Number(gradMarks);
  const has12 = Number.isFinite(m12) && m12 > 0;
  const hasGrad = Number.isFinite(mGrad) && mGrad > 0;

  if (language === "Hinglish") {
    if (isMasters) {
      const parts = [];
      if (twelfthBoard || has12) parts.push(`12th: ${twelfthBoard || "Board pending"}${has12 ? ` (${m12}%)` : ""}`);
      if (gradUniversity || hasGrad) parts.push(`Graduation: ${gradUniversity || "University pending"}${hasGrad ? ` (${mGrad}%)` : ""}`);
      const status = !hasGrad
        ? "Graduation marks verify karke exact university eligibility confirm karein."
        : mGrad >= 50
          ? "Strong Eligibility — mostly sabhi top UGC-entitled universities ke Master's program ke liye eligible."
          : mGrad >= 45
            ? "Borderline (45–49%) — specific universities / reserved category rules check karein."
            : "Below 45% — alternate certification/diploma ya flexible admission criteria wali university suggest karein.";
      return parts.length > 0 ? `${parts.join(" · ")} → ${status}` : status;
    }
    const status = !has12
      ? "12th board aur marks verify karke UG eligibility confirm karein."
      : m12 >= 50
        ? "Eligible — mostly sabhi top UGC-entitled universities ke Graduation program ke liye eligible."
        : m12 >= 40
          ? "Moderate marks — recognized board ke saath flexible UG admission options check karein."
          : "Below 40% — open/bridge eligibility options verify karein.";
    return `${twelfthBoard || "12th Board pending"}${has12 ? ` (${m12}%)` : ""} → ${status}`;
  }

  if (isMasters) {
    const parts = [];
    if (twelfthBoard || has12) parts.push(`12th: ${twelfthBoard || "Board pending"}${has12 ? ` (${m12}%)` : ""}`);
    if (gradUniversity || hasGrad) parts.push(`Graduation: ${gradUniversity || "University pending"}${hasGrad ? ` (${mGrad}%)` : ""}`);
    const status = !hasGrad
      ? "Confirm graduation marks to verify Master's eligibility."
      : mGrad >= 50
        ? "Eligible for most top UGC-entitled Master's programs."
        : mGrad >= 45
          ? "Borderline (45–49%) — check university-specific or reserved-category norms."
          : "Below 45% — explore universities with flexible entry criteria.";
    return parts.length > 0 ? `${parts.join(" · ")} → ${status}` : status;
  }
  const status = !has12
    ? "Confirm 12th board & marks to verify Graduation eligibility."
    : m12 >= 50
      ? "Eligible for most top UGC-entitled Graduation programs."
      : m12 >= 40
        ? "Moderate score — check flexible UG eligibility universities."
        : "Below 40% — verify NIOS/alternate eligibility pathways.";
  return `${twelfthBoard || "12th Board pending"}${has12 ? ` (${m12}%)` : ""} → ${status}`;
}

function buildFallbackPitch({
  leadName,
  course,
  university,
  tone,
  language,
  counsellorName,
  notes,
  profile,
  goal,
  budget,
  timeline,
  concern,
  isMasters,
  twelfthBoard,
  twelfthMarks,
  gradUniversity,
  gradMarks,
}) {
  const safeName = leadName || "there";
  const safeCourse = course || "the online degree program";
  const safeUniv = university || "a top UGC-entitled university";
  const safeCounsellor = counsellorName || "your Admissions Counsellor";
  const contextLine = notes ? `\nNote from previous discussion: "${notes.slice(0, 220)}"` : "";

  const qualProbing = buildQualificationProbing({
    isMasters,
    twelfthBoard,
    twelfthMarks,
    gradUniversity,
    gradMarks,
  });
  const baseProbing = buildProbingQuestions({
    leadName: safeName,
    profile,
    goal,
    budget,
    timeline,
    concern,
    course: safeCourse,
    university: safeUniv,
  });
  const probingQuestions = [...qualProbing, ...baseProbing].slice(0, 6);
  const eligibilityNote = buildEligibilityNote({
    isMasters,
    twelfthBoard,
    twelfthMarks,
    gradUniversity,
    gradMarks,
    language,
  });

  // Tailored value angle by profile
  const profileAngleEn =
    profile === "Working Professional"
      ? `Since you're working full-time, ${safeUniv}'s ${safeCourse} gives you 100% weekend/recorded flexibility so your job never suffers while you upgrade your credentials${goal ? ` for ${goal.toLowerCase()}` : ""}.`
      : profile === "Job Seeker"
        ? `Because you're actively looking for a job, earning a recognized ${safeCourse} from ${safeUniv} plus career/placement support helps you stand out to recruiters and qualify for stronger roles.`
        : profile === "Self-Employed / Business Owner"
          ? `As a business owner/self-employed professional, you can study at your own pace and apply practical concepts immediately to scale your operations${goal ? ` and achieve ${goal.toLowerCase()}` : ""}.`
          : profile === "Student / Fresher"
            ? `Starting ${safeCourse} at ${safeUniv} early lets you build a UGC-entitled degree while gaining internships, certifications, or work experience side by side.`
            : profile === "Homemaker / Career Break"
              ? `This flexible online ${safeCourse} from ${safeUniv} is ideal for restarting your career confidently from home with complete recorded & live mentor support.`
              : `${safeUniv}'s ${safeCourse} is UGC-entitled, fully flexible, and designed to fit around your schedule.`;

  const profileAngleHi =
    profile === "Working Professional"
      ? `Kyunki aap working professional hain, ${safeUniv} ka ${safeCourse} aapko 100% flexible weekend/recorded classes deta hai — job ke saath smoothly complete karke ${goal ? goal.toLowerCase() : "career growth"} achieve kar sakte hain.`
      : profile === "Job Seeker"
        ? `Kyunki aap job dekh rahe hain, ${safeUniv} ki recognized ${safeCourse} degree aur placement/career support aapko better interviews aur higher packages crack karne mein direct help karegi.`
        : profile === "Self-Employed / Business Owner"
          ? `Business / self-employed schedule ke according aap apne convenient time par padh sakte hain aur concepts seedha apne business ko grow karne mein apply kar sakte hain.`
          : profile === "Student / Fresher"
            ? `${safeUniv} se ${safeCourse} karne ka fayda yeh hai ki aap degree ke saath-saath internship, job ya skill certifications bhi parallel kar sakte hain.`
            : `${safeUniv} ka ${safeCourse} UGC-entitled aur fully flexible online program hai jo aapke schedule mein easily fit ho jata hai.`;

  const budgetLineEn =
    budget === "Needs No-Cost EMI"
      ? `You don't need to pay a lump sum — easy monthly No-Cost EMI options are available to make enrollment light on your pocket.`
      : budget === "Can Pay Semester-Wise"
        ? `You can comfortably pay semester-wise as you progress through the program.`
        : budget === "Can Pay Full Fee"
          ? `Since you're comfortable with full fee payment, let's check if you qualify for any upfront/annual fee benefit.`
          : `Flexible semester-wise payments and monthly EMI options are available depending on your comfort.`;

  const budgetLineHi =
    budget === "Needs No-Cost EMI"
      ? `Aapko lump sum dene ki zarurat nahi hai — easy monthly No-Cost EMI options available hain.`
      : budget === "Can Pay Semester-Wise"
        ? `Aap aaram se semester-wise fee pay kar sakte hain.`
        : budget === "Can Pay Full Fee"
          ? `Full fee payment par hum best upfront/annual fee benefit check kar sakte hain.`
          : `Aapke budget ke according semester-wise payment aur monthly EMI dono options available hain.`;

  const concernHandlerEn =
    concern === "Degree Recognition"
      ? `• Addressing Recognition: ${safeUniv}'s ${safeCourse} is UGC-entitled and accepted equally for private jobs, government exams, and higher studies.`
      : concern === "Time Management"
        ? `• Addressing Time: Recorded lectures + mobile access mean just 45–60 minutes a day (or weekends) is enough to stay on track.`
        : concern === "Budget / Fees"
          ? `• Addressing Fees: ${budgetLineEn}`
          : concern === "Placement Support"
            ? `• Addressing Placements: Includes career guidance, resume prep, interview readiness, and hiring partner opportunities.`
            : `• Key Assurance: UGC-entitled degree, flexible learning, and clear fee/EMI structure with zero hidden surprises.`;

  const timelineLineEn =
    timeline === "Immediate (This Intake)"
      ? `Since you're aiming for this intake, we should lock your eligibility and seat now to avoid missing the batch deadline.`
      : timeline === "Just Exploring"
        ? `No rush at all — I'll share the brochure and fee breakdown now so you can compare calmly and decide whenever ready.`
        : `Let's reserve your counselling slot and shortlist the right fee option so you're ready well before the next batch deadline.`;

  if (language === "Hinglish") {
    const opening =
      tone === "urgent"
        ? `Hello ${safeName}! Main ${safeCounsellor} bol raha/rahi hoon Compare Degree se. ${safeUniv} ke ${safeCourse} current batch ki seats close ho rahi hain — aapke profile ke according best option confirm karne call kiya hai.`
        : tone === "friendly"
          ? `Hi ${safeName}! Kaise hain aap? Main ${safeCounsellor} hoon Compare Degree se. Aapke ${profile || "career"} goals aur ${safeCourse} (${safeUniv}) inquiry ke baare mein baat karni thi.`
          : `Namaste ${safeName}, main ${safeCounsellor} hoon Compare Degree se. Aapki ${safeCourse} (${safeUniv}) inquiry ke regarding call kiya hai — pehle aapke goals samajh kar best fit suggest karoon?`;

    const callPitch = `${opening}${contextLine}

1. Confirm Eligibility First (${isMasters ? "Master's / PG" : "Graduation / UG"}):
   • ${eligibilityNote}

2. Personalized Fit (${profile || "Your Profile"}${goal ? ` · Goal: ${goal}` : ""}):
   • ${profileAngleHi}

3. Budget & Fee Flexibility:
   • ${budgetLineHi}

3. Key Objection / Concern Handling${concern ? ` (${concern})` : ""}:
   • "Degree valid hogi?" → Bilkul, ${safeUniv} ki degree UGC-entitled hai aur regular degree ke equivalent hai.
   • "Time manage hoga?" → Recorded lectures & weekend classes hain, daily 45–60 min kaafi hai.
   • "Feezy / EMI?" → ${budgetLineHi}

4. Closing CTA${timeline ? ` (${timeline})` : ""}:
   • "${safeName}, main abhi WhatsApp par ${safeUniv} - ${safeCourse} ka brochure aur exact EMI sheet bhej raha/rahi hoon. Kya main aaj shaam 5 min ki confirmation call schedule kar loon?"`;

    const whatsappPitch = `Hi ${safeName} 👋\n\nThis is ${safeCounsellor} from *Compare Degree* regarding *${safeCourse}* at *${safeUniv}*.\n\n${profile ? `🎯 Built for: *${profile}*\n` : ""}${goal ? `🚀 Goal: *${goal}*\n` : ""}✅ UGC-Entitled Recognized Degree\n✅ Flexible Live + Recorded Classes\n✅ ${budget === "Needs No-Cost EMI" ? "No-Cost Monthly EMI Available" : "Semester-Wise & EMI Options"}\n\nReply *YES* and I'll share the brochure & exact fee breakdown!`;

    return { callPitch, whatsappPitch, probingQuestions, mode: "smart_template" };
  }

  const opening =
    tone === "urgent"
      ? `Hello ${safeName}, this is ${safeCounsellor} from Compare Degree. Admissions for the current ${safeCourse} intake at ${safeUniv} are closing shortly, so I wanted to finalize the best fit for you right away.`
      : tone === "friendly"
        ? `Hi ${safeName}! This is ${safeCounsellor} from Compare Degree. Thanks for inquiring about ${safeCourse} at ${safeUniv} — I'd love to tailor this recommendation around your exact goals.`
        : `Hello ${safeName}, this is ${safeCounsellor} calling from Compare Degree regarding ${safeCourse} at ${safeUniv}. Before jumping into details, I'd love to understand your goals so I can guide you accurately.`;

  const callPitch = `${opening}${contextLine}

1. Confirm Eligibility First (${isMasters ? "Master's / PG" : "Graduation / UG"}):
   • ${eligibilityNote}

2. Personalized Fit (${profile || "Prospective Learner"}${goal ? ` · Goal: ${goal}` : ""}):
   • ${profileAngleEn}

3. Fee & Payment Flexibility:
   • ${budgetLineEn}

3. Objection & Concern Handling${concern ? ` (Focused on: ${concern})` : ""}:
   ${concernHandlerEn}

4. Timeline & Closing CTA:
   • ${timelineLineEn}
   • "${safeName}, I'll send the official ${safeUniv} ${safeCourse} brochure and tailored fee plan to your WhatsApp now. Shall we lock a quick 5-minute call later today to finalize your eligibility check?"`;

  const whatsappPitch = `Hi ${safeName} 👋\n\nI'm ${safeCounsellor} from *Compare Degree* following up on *${safeCourse}* at *${safeUniv}*.\n\n${profile ? `🎯 Tailored for: *${profile}*\n` : ""}${goal ? `🚀 Goal: *${goal}*\n` : ""}• UGC-entitled degree from ${safeUniv}\n• Flexible live + recorded classes\n• ${budget === "Needs No-Cost EMI" ? "Easy No-Cost EMI available" : "Semester-wise & EMI payment options"}\n\nReply *YES* and I'll share the syllabus & fee plan!`;

  return { callPitch, whatsappPitch, probingQuestions, mode: "smart_template" };
}

async function generateWithAI(prompt) {
  if (process.env.GEMINI_API_KEY) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
          signal: AbortSignal.timeout(15000),
        }
      );
      const data = await res.json().catch(() => ({}));
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (res.ok && text) return { text, provider: "gemini" };
    } catch {}
  }

  if (process.env.OPENAI_API_KEY) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }],
          temperature: 0.7,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json().catch(() => ({}));
      const text = data?.choices?.[0]?.message?.content;
      if (res.ok && text) return { text, provider: "openai" };
    } catch {}
  }

  return null;
}

export async function POST(request) {
  try {
    const session = await getSession(request);
    if (!session?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    await initDatabase();
    const db = getDbPool();

    const [uRows] = await db.query(
      `SELECT u.id, u.name, u.role, u.is_active,
              GREATEST(
                COALESCE(un.allow_sales_pitch, 0),
                COALESCE((SELECT MAX(un2.allow_sales_pitch) FROM units un2 WHERE un2.head_user_id = u.id AND un2.is_active = 1), 0)
              ) AS allowed
       FROM users u
       LEFT JOIN units un ON u.unit_id = un.id AND un.is_active = 1
       WHERE u.id = ?
       LIMIT 1`,
      [session.id]
    );
    const liveUser = uRows[0];
    if (!liveUser || !Number(liveUser.is_active)) {
      return NextResponse.json({ success: false, error: "Account inactive" }, { status: 403 });
    }
    if (liveUser.role !== "Admin" && Number(liveUser.allowed) !== 1) {
      return NextResponse.json(
        { success: false, error: "Sales Pitch tab is not enabled for your unit." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const leadName = String(body.leadName || "").trim();
    const course = String(body.course || "").trim();
    const university = String(body.university || "").trim();
    const tone = String(body.tone || "consultative").trim().toLowerCase();
    const language = String(body.language || "English").trim();
    const notes = String(body.notes || "").trim();

    // Probing & profiling attributes
    const profile = String(body.profile || "").trim();
    const goal = String(body.goal || "").trim();
    const budget = String(body.budget || "").trim();
    const timeline = String(body.timeline || "").trim();
    const concern = String(body.concern || "").trim();

    // Qualification & eligibility fields
    const programLevel = String(body.programLevel || "").trim();
    const isMasters =
      programLevel === "masters"
        ? true
        : programLevel === "graduation"
          ? false
          : isMastersCourse(course);
    const twelfthBoard = String(body.twelfthBoard || "").trim();
    const twelfthMarks = String(body.twelfthMarks || "").trim();
    const gradUniversity = String(body.gradUniversity || "").trim();
    const gradMarks = String(body.gradMarks || "").trim();

    if (!course && !university) {
      return NextResponse.json(
        { success: false, error: "Please select a course or university." },
        { status: 400 }
      );
    }

    const qualProbing = buildQualificationProbing({
      isMasters,
      twelfthBoard,
      twelfthMarks,
      gradUniversity,
      gradMarks,
    });
    const baseProbing = buildProbingQuestions({
      leadName,
      profile,
      goal,
      budget,
      timeline,
      concern,
      course,
      university,
    });
    const probingQuestions = [...qualProbing, ...baseProbing].slice(0, 6);
    const eligibilityNote = buildEligibilityNote({
      isMasters,
      twelfthBoard,
      twelfthMarks,
      gradUniversity,
      gradMarks,
      language,
    });

    const prompt = `You are a top admissions sales coach for Compare Degree (India).
Generate a probing-and-profiling driven admissions sales pitch in ${language} with a ${tone} tone.

Lead Name: ${leadName || "Prospective Student"}
Counsellor Name: ${liveUser.name || "Admissions Counsellor"}
University: ${university || "Top UGC-entitled University"}
Course: ${course || "Online Degree Program"} (${isMasters ? "Master's / PG" : "Graduation / UG"})
Lead Profile: ${profile || "Unknown (ask probing question first)"}
Primary Goal: ${goal || "Unknown (ask probing question first)"}
Payment Preference: ${budget || "Not discussed yet"}
Joining Timeline: ${timeline || "Not discussed yet"}
Main Concern / Objection: ${concern || "None stated yet"}
12th Board & Marks: ${twelfthBoard || "Not asked yet"} ${twelfthMarks ? `(${twelfthMarks}%)` : ""}
${isMasters ? `Graduation University & Marks: ${gradUniversity || "Not asked yet"} ${gradMarks ? `(${gradMarks}%)` : ""}` : ""}
Eligibility Assessment: ${eligibilityNote}
${notes ? `Previous Notes: ${notes.slice(0, 300)}` : ""}

Provide THREE clearly separated sections using the exact markers:
1. CALL_PITCH: Natural consultative call script tailored to the lead's introduction, profile, goal & eligibility (Opening, Personalized Value, Eligibility Check, Fee/EMI Flexibility, Objection Handling, Closing CTA).
---PROBING---
4 to 6 short, sharp probing/discovery questions including qualification verification (${isMasters ? "12th board & marks, graduation university & marks" : "12th board & marks"}) that the counsellor should ask right after the introduction on the call (one per line, no numbering needed).
---WHATSAPP---
Concise WhatsApp follow-up message (max 90 words) ready to send.`;

    const aiRes = await generateWithAI(prompt);
    if (aiRes?.text) {
      const [part1, rest = ""] = aiRes.text.split("---PROBING---");
      const [probingRaw = "", waRaw = ""] = rest.split("---WHATSAPP---");
      const aiProbing = probingRaw
        .split("\n")
        .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
        .filter((l) => l.length > 8);

      return NextResponse.json({
        success: true,
        callPitch: (part1 || "").replace(/^1\.\s*CALL_PITCH:?/i, "").trim(),
        probingQuestions: aiProbing.length > 0 ? aiProbing : probingQuestions,
        whatsappPitch: waRaw.trim(),
        provider: aiRes.provider,
      });
    }

    const fallback = buildFallbackPitch({
      leadName,
      course,
      university,
      tone,
      language,
      counsellorName: liveUser.name,
      notes,
      profile,
      goal,
      budget,
      timeline,
      concern,
      isMasters,
      twelfthBoard,
      twelfthMarks,
      gradUniversity,
      gradMarks,
    });

    return NextResponse.json({
      success: true,
      callPitch: fallback.callPitch,
      probingQuestions: fallback.probingQuestions,
      whatsappPitch: fallback.whatsappPitch,
      eligibilityNote,
      provider: fallback.mode,
    });
  } catch (error) {
    console.error("POST /api/leads/sales-pitch error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
