<script setup lang="ts">
import { guides } from './syntwinGuide'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import SynTwinBrand from '../components/SynTwinBrand.vue'
import { ArrowRight, ArrowUpRight, Armchair, Building2, DoorOpen, MapPin } from 'lucide-vue-next'
const route = useRoute()
const page = computed(() => route.path.split('/').pop() || 'home')
const guide = computed(() => guides[page.value as keyof typeof guides])
const unavailableSeats = new Set([2, 5, 10, 15])
const seatNumbers = Array.from({ length: 24 }, (_, index) => index + 1)
</script>
<template>
  <div id="syntwin-top" class="syntwin">
    <header class="site-header">
      <div class="wrap navigation">
        <div class="header-brand"><SynTwinBrand /><span>{{ 'Smart Classroom Digital Twin' }}</span></div>
        <nav aria-label="Main navigation">
          <RouterLink to="/syntwin/booking-options">{{ 'Booking options' }}</RouterLink>
          <RouterLink to="/syntwin/how-it-works">{{ 'How it works' }}</RouterLink>
          <RouterLink to="/syntwin/help">{{ 'Help' }}</RouterLink>
          <RouterLink to="/syntwin/about">{{ 'About us' }}</RouterLink>
          <RouterLink to="/syntwin/login" class="nav-action">{{ 'Sign in' }} <ArrowUpRight :size="15" /></RouterLink>
        </nav>
      </div>
    </header>

    <main>
      <template v-if="guide">
        <section class="guide-hero">
          <div class="wrap">
            <RouterLink to="/">{{ 'SynTwin home' }}</RouterLink>
            <h1>{{ (guide.title) }}</h1>
            <p>{{ guide.summary }}</p>
          </div>
        </section>
        <div class="wrap guide-layout">
          <nav class="guide-nav" aria-label="On this page">
            <strong>{{ 'On this page' }}</strong>
            <a v-for="(section, index) in guide.sections" :key="section.title" :href="'#guide-' + index">{{ (section.title) }}</a>
            <a href="#guide-example">{{ guide.example[0] }}</a>
            <a v-if="page === 'about'" href="#support-heading">{{ 'Project contact' }}</a>
          </nav>
          <div class="guide-body">
            <section v-for="(section, index) in guide.sections" :id="'guide-' + index" :key="section.title">
              <h2>{{ (section.title) }}</h2>
              <dl>
                <div v-for="[title, detail] in section.entries" :key="title">
                  <dt>{{ title }}</dt><dd>{{ detail }}</dd>
                </div>
              </dl>
            </section>
            <aside id="guide-example"><h2>{{ guide.example[0] }}</h2><p>{{ guide.example[1] }}</p></aside>
          </div>
        </div>
      </template>
      <section v-if="page === 'home'" class="hero">
        <div class="wrap hero-grid">
          <div class="hero-copy">
            <p class="eyebrow">{{ 'UTM Faculty of Computing' }}</p>
            <h1>{{ 'Find the right classroom.' }}</h1>
            <p class="intro">{{ 'Compare available spaces at the Faculty of Computing, request a room or seat, and track the outcome from your student workspace.' }}</p>
            <div class="hero-actions">
              <RouterLink class="primary" to="/syntwin/login">{{ 'Open student workspace' }} <ArrowRight :size="17" /></RouterLink>
              <RouterLink to="/syntwin/booking-options">{{ 'Booking options' }}</RouterLink>
            </div>
          </div>
          <figure class="hero-plan">
            <figcaption><span><MapPin :size="16" /> N28 · Bilik Kuliah 3</span><span class="plan-label">SAMPLE FLOOR PLAN</span></figcaption>
            <div class="blueprint" role="img" aria-label="Illustrative classroom floor plan with available and unavailable seats">
              <div class="screen">{{ 'Teaching area' }}</div>
              <div class="hero-seats" aria-hidden="true">
                <span v-for="number in seatNumbers" :key="number" :class="{ unavailable: unavailableSeats.has(number) }">{{ unavailableSeats.has(number) ? '×' : number }}</span>
              </div>
              <div class="entry"><DoorOpen :size="15" /> {{ 'Entrance' }}</div>
            </div>
            <div class="hero-legend"><span><i></i> {{ 'Available' }}</span><span><i></i> {{ 'Unavailable' }}</span></div>
          </figure>
        </div>
      </section>

      <section v-if="page === 'home'" class="wrap campus-feature">
        <figure>
          <img class="campus-art" src="/assets/syntwin-classroom-illustration.svg" alt="Illustrated classroom with a teaching area and individual study desks" width="720" height="450" loading="lazy" />
          <figcaption>SynTwin classroom illustration · Not a surveyed floor plan</figcaption>
        </figure>
        <div><h2>Built around campus study spaces</h2><p>Find a room for group work or choose a seat for individual study. The classroom view shows how availability is presented before you submit a request.</p><RouterLink to="/syntwin/booking-options">Compare room and seat booking <ArrowRight :size="16" /></RouterLink></div>
      </section>
      <section v-if="page === 'home'" id="options" class="wrap options" aria-labelledby="options-heading">
        <h2 id="options-heading">{{ 'Two ways to book' }}</h2>
        <div class="option-grid">
          <article>
            <span class="option-icon"><Building2 :size="23" /></span>
            <h3>{{ 'Whole classroom' }}</h3>
            <p>Request exclusive use of a classroom for group discussions, project work or practice sessions. Compare room capacity and availability before submitting.</p>
          </article>
          <article>
            <span class="option-icon"><Armchair :size="23" /></span>
            <h3>{{ 'Individual seat' }}</h3>
            <p>Choose a free seat on the floor plan when a classroom is open for shared study. The layout shows which seats are available before you submit.</p>
          </article>
        </div>
      </section>

      <section v-if="page === 'home'" id="workflow" class="workflow" aria-labelledby="workflow-heading">
        <div class="wrap workflow-inner">
          <div><h2 id="workflow-heading">{{ 'How booking works' }}</h2><p>Check your options before committing to a time.</p></div>
          <ol class="steps">
            <li><div><h3>{{ 'Choose a date and space' }}</h3><p>Compare rooms, room capacity and available time slots.</p></div></li>
            <li><div><h3>{{ 'Review and submit' }}</h3><p>Check the selected classroom, time and seat if applicable, then submit your request.</p></div></li>
            <li><div><h3>{{ 'Track the outcome' }}</h3><p>Open My requests to see if your request is pending, approved or declined.</p></div></li>
          </ol>
        </div>
      </section>

      <section v-if="page === 'home'" class="wrap status-guide" aria-labelledby="status-heading">
        <div><h2 id="status-heading">{{ 'Know where your request stands' }}</h2><p>After submitting, check <strong>{{ 'My requests' }}</strong> in the student workspace for the latest outcome.</p></div>
        <dl class="status-list">
          <div><dt><span class="pending">{{ 'Pending' }}</span></dt><dd>Your request was submitted and is awaiting review.</dd></div>
          <div><dt><span class="approved">{{ 'Approved' }}</span></dt><dd>Your selected room or seat has been approved in the demo.</dd></div>
          <div><dt><span class="declined">{{ 'Declined' }}</span></dt><dd>Choose another time, room or seat and submit a new request.</dd></div>
        </dl>
      </section>
      <section v-if="page === 'home'" id="faq" class="wrap faq" aria-labelledby="faq-heading">
        <div><h2 id="faq-heading">{{ 'Booking questions' }}</h2><p>What to know before using SynTwin.</p></div>
        <div class="faq-items">
          <details><summary>When is my booking confirmed?</summary><p>A submitted request starts as Pending. Check My requests for the review outcome.</p></details>
          <details><summary>What if my preferred time or seat is unavailable?</summary><p>Choose another available time or classroom. For shared study, you can also choose a different available seat.</p></details>
          <details><summary>Does this reserve a real classroom at UTM?</summary><p>SynTwin is a course prototype. The timetable is sample data. An approval in SynTwin does not reserve university facilities.</p></details>
        </div>
      </section>
      <section v-if="page === 'about'" class="wrap support-profile" aria-labelledby="support-heading">
        <div class="author-bio">
          <p class="author-role">Project author · SynTwin</p>
          <h2 id="support-heading">Felix Liew</h2>
          <p>Felix Liew is the project author and point of contact for SynTwin, a classroom booking prototype for the UTM Faculty of Computing.</p>
          <p>The project explores how students can check classroom availability, choose a room or seat, and see the outcome of a booking request in one place.</p>
          <figure v-if="page === 'about'" class="author-signoff">
            <img src="/assets/felix-liew-signature.png" alt="Handwritten signature of Felix Liew" width="2172" height="724" loading="lazy" />
            <figcaption><strong>Felix Liew</strong><span>Project author, SynTwin</span></figcaption>
          </figure>
        </div>
        <div class="contact-panel">
          <h3>Contact Felix</h3>
          <p>Get in touch for project enquiries or to share feedback about the prototype.</p>
          <dl>
            <div><dt>{{ 'Phone' }}</dt><dd><a href="tel:+601116316729">+60 01116316729</a></dd></div>
            <div><dt>{{ 'Email' }}</dt><dd><a href="mailto:changqing.se@gmail.com">changqing.se@gmail.com</a></dd></div>
            <div><dt>{{ 'GitHub repository' }}</dt><dd></dd></div>
          </dl>
        </div>
      </section>
      <section class="closing" aria-labelledby="closing-heading">
        <div class="wrap closing-inner"><div><h2 id="closing-heading">{{ 'Student workspace' }}</h2><p>Sign in to check availability and manage your requests.</p></div><RouterLink class="primary" to="/syntwin/login">{{ 'Go to sign in' }} <ArrowRight :size="17" /></RouterLink></div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="wrap footer-content">
        <div class="footer-top">
          <SynTwinBrand />
          <nav aria-label="Footer navigation">
            <a href="#disclaimer">{{ 'Disclaimer' }}</a>
            <a href="#cookies">{{ 'Cookies' }}</a>
          </nav>
        </div>
        <div class="footer-grid">
          <section id="disclaimer">
            <h2>{{ 'Disclaimer' }}</h2>
            <p>SynTwin is a SCSM2113 course prototype. SynTwin uses a sample timetable and records approvals within the prototype. Requests made here do not reserve UTM facilities.</p>
          </section>
          <section id="cookies">
            <h2>{{ 'Cookies and browser storage' }}</h2>
            <p>SynTwin uses a session cookie to keep you signed in and browser storage to remember language and cookie choices. Booking requests are stored on the server.</p>
          </section>
          <section>
            <h2>{{ 'Project contact' }}</h2>
            <p><a href="mailto:changqing.se@gmail.com">changqing.se@gmail.com</a></p>
            <h2>{{ 'Technology stack' }}</h2>
            <p>Vue · Tailwind CSS · TypeScript<br />FastAPI · SQLite</p>
          </section>
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.syntwin{min-height:100vh;background:#fff;color:#15253a;font:16px/1.55 system-ui,sans-serif;--blue:#1c55b5;--line:#dce4ed;--muted:#4d5f75}
.wrap{width:min(1160px,calc(100% - 48px));margin-inline:auto}
.site-header{border-bottom:1px solid var(--line)}
.navigation,.footer-top{display:flex;justify-content:space-between;align-items:center;gap:16px;min-height:68px}
nav,.nav-action,.hero-actions,.primary{display:flex;align-items:center}
nav{gap:24px;font-size:14px}.syntwin a{color:var(--blue);text-decoration:none}.syntwin a:hover{text-decoration:underline}.syntwin a:focus-visible{outline:3px solid #6186d0;outline-offset:4px}
.nav-action{gap:7px;font-weight:650}.hero{background:#f3f7fc;border-bottom:1px solid var(--line)}
.hero-grid{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:clamp(30px,6vw,84px);padding-block:clamp(48px,8vw,108px)}
.eyebrow{font-size:14px;font-weight:650;color:#3e5675;margin:0 0 16px}
h1,h2,h3{margin:0;font-weight:680;letter-spacing:-.04em;line-height:1.1}
h1{font-size:clamp(48px,6.4vw,84px);max-width:9ch}.intro{max-width:40ch;color:var(--muted);font-size:18px;margin:20px 0 26px}
.hero-actions{gap:18px;flex-wrap:wrap;font-size:14px}.hero-actions .primary{gap:8px;background:var(--blue);color:#fff;border-radius:6px;padding:12px 16px;font-weight:650}
.hero-plan{margin:0;padding:18px;border:1px solid #354b65;border-radius:10px;background:#12253c;color:#e3edf8}
figcaption,.hero-legend{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:13px}
figcaption>span:first-child,.entry,.hero-legend span{display:flex;align-items:center;gap:7px}.plan-label{color:#c1d0e4;font-size:11px}
.blueprint{margin-block:14px;padding:16px;border:1px solid #3e5875;border-radius:6px;background:#172e49}
.screen{text-align:center;padding:5px;background:#264565;border-radius:3px;font-size:12px}
.hero-seats{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin:16px 0}
.hero-seats span{display:grid;place-items:center;height:28px;border-radius:4px;background:#204c4f;color:#d0f5e5;border:1px solid #598b82;font-size:12px}
.hero-seats .unavailable{background:#4e3447;color:#f9d4e3;border-color:#a07189}
.entry{justify-content:end;color:#c1d0e4;font-size:12px}.hero-legend{justify-content:start;gap:18px}.hero-legend i{width:8px;height:8px;border-radius:50%;background:#9dd8bb}.hero-legend span+span i{background:#e5a9c2}
.options{padding-block:48px 54px}.options h2{font-size:clamp(28px,4vw,40px)}
.option-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:24px}.option-grid article{padding:20px 22px;border-left:3px solid #c5d6ec;background:#f6f8fb}.option-icon{color:var(--blue);display:inline-flex;margin-bottom:10px}.option-grid h3{font-size:21px}.option-grid p{color:var(--muted);margin:7px 0 0}
.site-footer{background:#f6f8fb;border-top:1px solid var(--line)}.footer-top{border-bottom:1px solid var(--line)}.footer-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;padding-block:24px}
.footer-grid h2{font-size:14px;letter-spacing:0}.footer-grid p{font-size:14px;color:var(--muted);margin:7px 0 14px}.footer-grid a{overflow-wrap:anywhere}
@media(max-width:760px){.wrap{width:calc(100% - 32px)}.hero-grid,.footer-grid{grid-template-columns:1fr}.footer-grid{gap:10px}}
@media(max-width:480px){.option-grid{grid-template-columns:1fr}.navigation nav,.footer-top nav{gap:12px}}
.header-brand{display:flex;align-items:center;gap:16px}.header-brand>span{border-left:1px solid var(--line);padding-left:16px;font-size:13px;color:var(--muted)}
.navigation nav>a:not(.nav-action){color:#314661}.navigation .nav-action{border:1px solid #b9cbe3;border-radius:6px;padding:7px 12px;white-space:nowrap}
h1{max-width:12ch;font-size:clamp(44px,5.6vw,76px)}
.workflow{background:#f4f7fb;border-block:1px solid var(--line)}.workflow-inner,.faq{display:grid;grid-template-columns:1fr 1.45fr;gap:clamp(24px,6vw,76px);padding-block:56px}
.workflow h2,.faq h2,.closing h2{font-size:clamp(28px,4vw,40px)}.workflow p,.faq p,.closing p{margin:8px 0 0;color:var(--muted)}
.steps{counter-reset:step;list-style:none;margin:0;padding:0}.steps li{counter-increment:step;display:flex;align-items:flex-start;gap:15px;padding:15px 0;border-bottom:1px solid var(--line)}.steps li:first-child{padding-top:0}.steps li:last-child{border-bottom:0;padding-bottom:0}
.steps li::before{content:counter(step);flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#e0eaf8;color:#204e94;font-size:14px;font-weight:700}.steps h3{font-size:19px}
.faq-items details{padding:14px 0;border-bottom:1px solid var(--line)}.faq-items details:first-child{border-top:1px solid var(--line)}.faq-items summary{cursor:pointer;font-weight:650}
.closing{background:#12253c;color:#fff}.closing-inner{display:flex;justify-content:space-between;align-items:center;gap:24px;flex-wrap:wrap;padding-block:40px}.closing p{color:#cbd8e8}.closing .primary{gap:8px;background:#fff;color:#12253c;border-radius:6px;padding:10px 14px;font-weight:650}
@media(max-width:850px){.header-brand>span{display:none}}
@media(max-width:760px){.workflow-inner,.faq{grid-template-columns:1fr;padding-block:38px}}
@media(max-width:480px){.navigation{flex-wrap:wrap;padding-block:10px}.navigation nav{flex-wrap:wrap}}
.navigation .router-link-active:not(.nav-action){color:var(--blue);text-decoration:underline;text-underline-offset:6px}
.campus-feature{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:clamp(24px,6vw,76px);padding-block:56px}
.campus-feature figure{margin:0}.campus-feature .campus-art{display:block;width:100%;height:auto;border:1px solid #c8d7eb;border-radius:10px}
.campus-feature figcaption{margin-top:8px;color:var(--muted)}.campus-feature h2{font-size:clamp(29px,4vw,44px)}.campus-feature p{color:var(--muted);margin:14px 0}.campus-feature a{display:inline-flex;align-items:center;gap:8px;font-weight:650}
@media(max-width:760px){.campus-feature{grid-template-columns:1fr;padding-block:38px}}
.hero{background-color:#f3f7fc;background-image:linear-gradient(90deg,#9ab5d51a 1px,transparent 1px),linear-gradient(#9ab5d51a 1px,transparent 1px);background-size:28px 28px}
.hero-plan{box-shadow:0 22px 36px #12253c25}.campus-feature{border-bottom:1px solid var(--line)}
.status-guide{display:grid;grid-template-columns:1fr 1.45fr;gap:clamp(24px,6vw,76px);padding-block:56px;border-bottom:1px solid var(--line)}
.status-guide h2{font-size:clamp(28px,4vw,40px)}.status-guide p,.status-list dd{color:var(--muted);margin:8px 0 0}.status-list{margin:0;display:grid;gap:10px}
.status-list>div{display:grid;grid-template-columns:100px 1fr;align-items:start;gap:10px;background:#f5f8fc;border:1px solid var(--line);border-radius:6px;padding:13px}.status-list dd{margin:0}.status-list dt span{display:inline-block;padding:3px 8px;border-radius:4px;font-size:13px;font-weight:700}.pending{color:#774609;background:#fff1d5}.approved{color:#14583a;background:#dcf3e7}.declined{color:#812b48;background:#f7e4eb}
@media(max-width:760px){.status-guide{grid-template-columns:1fr;padding-block:38px}}
.support-profile{display:grid;grid-template-columns:1fr 1.45fr;gap:clamp(24px,6vw,76px);padding-block:42px 56px;border-top:1px solid var(--line)}
.support-profile h2{font-size:clamp(28px,4vw,38px)}.support-profile p{color:var(--muted);margin:10px 0 0}
.support-profile dl{margin:0;border:1px solid var(--line);border-radius:8px}.support-profile dl>div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:12px;padding:13px 16px}.support-profile dl>div+div{border-top:1px solid var(--line)}.support-profile dt{font-weight:650}.support-profile dd{margin:0;overflow-wrap:anywhere}
@media(max-width:760px){.support-profile{grid-template-columns:1fr}}
.support-profile{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);align-items:start}
.author-bio{border-left:3px solid var(--blue);padding:12px 0 12px 24px}.author-bio .author-role{margin:0 0 10px;color:var(--blue);font-size:14px;font-weight:650}.author-bio h2{font-size:clamp(38px,5vw,58px)}.author-bio p{max-width:53ch;margin-top:14px}
.contact-panel{background:#f4f7fb;border:1px solid var(--line);border-radius:8px;padding:22px}.contact-panel h3{font-size:21px}.contact-panel>p{margin:8px 0 16px}.contact-panel dl{background:#fff}
@media(max-width:760px){.support-profile{grid-template-columns:1fr}.author-bio{padding-left:16px}}
.guide-hero{padding-block:clamp(38px,6vw,76px);background:#edf3fb;border-bottom:1px solid var(--line)}
.guide-hero h1{max-width:none;margin:12px 0;font-size:clamp(40px,6vw,72px)}.guide-hero p{max-width:62ch;color:var(--muted);font-size:18px;margin:0}
.guide-layout{display:grid;grid-template-columns:minmax(175px,235px) minmax(0,1fr);gap:clamp(24px,6vw,76px);padding-block:44px 62px}
.guide-nav{display:flex;align-items:flex-start;flex-direction:column;gap:12px;position:sticky;top:24px;align-self:start;border-left:2px solid var(--line);padding:8px 16px}.guide-nav strong{color:#15253a}
.guide-body section+section,.guide-body aside{margin-top:34px}.guide-body section,.guide-body aside{scroll-margin-top:24px}.guide-body h2{font-size:clamp(23px,4vw,33px)}
.guide-body dl{margin:18px 0 0}.guide-body dl>div{padding:16px 0;border-top:1px solid var(--line)}.guide-body dt{font-weight:700}.guide-body dd,.guide-body p{margin:6px 0 0;color:var(--muted);max-width:72ch}
.guide-body aside{padding:22px;background:#f0f5fc;border-left:3px solid var(--blue)}
@media(max-width:700px){.guide-layout{grid-template-columns:1fr;padding-block:28px 38px}.guide-nav{position:static}}
.author-signoff{margin:24px 0 0;padding-top:16px;border-top:1px solid var(--line)}
.author-signoff img{display:block;width:min(100%,200px);height:auto;margin-bottom:8px}
.author-signoff figcaption{display:grid;gap:2px;color:var(--muted)}
.author-signoff strong{color:#15253a;font-size:15px}
</style>
