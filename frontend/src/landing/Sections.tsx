import { Link } from 'react-router-dom'
import { carryDepartment, DEPARTMENTS } from './departments'
import './Sections.css'

const PROBLEMS = [
  { t: 'المعلومة موجودة، لكن الوصول إليها بطيء', d: 'يبحث الموظف يدويًا في ملفات القسم ليجد بندًا واحدًا في سياسة أو نموذج.' },
  { t: 'الإجابة العامة لا تذكر مصدرها', d: 'لا يعرف الموظف من أين جاءت المعلومة، فلا يستطيع أن يثق بها أو يراجعها.' },
  { t: 'لا أحد يعرف من سأل عن ماذا', d: 'دون سجل ثابت يصعب تدقيق الاستخدام أو ضبط تكلفته.' },
]

export function Problem() {
  return (
    <section className="sec" id="problem" aria-labelledby="problem-title">
      <h2 id="problem-title" className="sec__title sec__title--center">إيش القضية اللي تحلها؟</h2>
      <ul className="rows">
        {PROBLEMS.map((p) => (
          <li key={p.t} className="rows__item">
            <h3 className="rows__title">{p.t}</h3>
            <p className="rows__text">{p.d}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Solution() {
  return (
    <section className="sec" id="platform" aria-labelledby="solution-title">
      <h2 id="solution-title" className="sec__title sec__title--center">ايش تقدّم المنصة؟</h2>
      <div className="bento">
        <article className="bento__big">
          <h3 className="bento__title">إجابة من مستندات مصرّح لك بها، مع مصدرها</h3>
          <p className="bento__text">لا تُعرض إجابة دون اقتباس من المستند الذي استندت إليه، فتتحقق منه بنفسك.</p>
          <blockquote className="quote">
            <span className="quote__src">سياسة الإجازة السنوية · ص ٣</span>
            «تُمنح الإجازة السنوية ثلاثين يومًا لمن أتم خمس سنوات خدمة.»
            <span className="quote__cap">اقتباس توضيحي</span>
          </blockquote>
        </article>
      </div>
    </section>
  )
}

const FAQ = [
  ['من أي مستندات تأتي الإجابات؟', 'من المستندات المعتمدة في قسمك، وفي أي قسم آخر تسأله مما نُشر لك الاطلاع عليه فقط. وتُعرض مع كل إجابة مصدرها لتتحقق منه بنفسك.'],
  ['ماذا يحدث إذا انتهى رصيد أسئلتي؟', 'يُقفل صندوق السؤال مع رسالة توضح السبب. الحدّ يومي وشهري ويُضبط بسياسة الشركة، وللتفاصيل تواصل مع مسؤول النظام.'],
  ['هل تُحفظ أسئلتي؟', 'نعم، في محادثات خاصة بك. سجل المحادثات ثابت ولا يُعدَّل.'],
  ['ماذا لو لم توجد إجابة في المستندات؟', 'تعرض المنصة ذلك صراحة دون ذكر مصادر، ولا تخمّن إجابة.'],
]

export function Faq() {
  return (
    <section className="sec sec--narrow" id="faq" aria-labelledby="faq-title">
      <h2 id="faq-title" className="sec__title sec__title--center">الأسئلة الشائعة</h2>
      <div className="faq">
        {FAQ.map(([q, a]) => (
          <details key={q} className="faq__item">
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="foot__grid">
        <div className="foot__brand">
          <span className="foot__name">منصة الذكاء الاصطناعي</span>
          <p>منصة داخلية تجيب موظفي الشركة من مستندات قسمهم المعتمدة فقط، مع مصدر لكل إجابة.</p>
        </div>
        <div className="foot__col">
          <h2 className="foot__h">الأقسام</h2>
          {DEPARTMENTS.map((d) => (
            <Link key={d.id} to="/app" onClick={() => carryDepartment(d.name)}>{d.name}</Link>
          ))}
        </div>
        <nav className="foot__col" aria-label="أقسام الصفحة">
          <h2 className="foot__h">الصفحة</h2>
          <a href="#problem">القضية اللي تحلها</a>
          <a href="#platform">ايش تقدّم المنصة</a>
          <a href="#faq">الأسئلة الشائعة</a>
        </nav>
      </div>
      <div className="foot__bar">
        <span>© ٢٠٢٦ منصة الذكاء الاصطناعي</span>
        <a href="#top">العودة للأعلى</a>
      </div>
    </footer>
  )
}
