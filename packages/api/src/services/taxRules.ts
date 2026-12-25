/**
 * Malaysian income tax rules for resident individuals with employment income
 * (Form BE), one entry per Year of Assessment (YA).
 *
 * This file is the only place tax figures live. To update for a new year, add
 * an entry to TAX_YEARS, record where the figures came from, and set
 * `checkedOn`. Set `check` on any figure that still needs confirming: the app
 * shows that note to the user.
 */

export interface Condition {
  id: string;
  /** Worded so that "yes" always counts towards qualifying */
  text: string;
}

export interface Relief {
  id: string;
  name: string;
  group: 'Personal' | 'Everyday' | 'Medical' | 'Education' | 'Savings and insurance' | 'Family' | 'Home';
  /** Most that can be claimed in the year, in RM (per claim when `perClaim`) */
  limit: number;
  /** Claims here also count towards this wider relief's limit */
  parent?: string;
  /** A set amount rather than what was spent, e.g. spouse relief */
  fixed?: boolean;
  /** The limit applies to each claim separately, e.g. one claim per child */
  perClaim?: boolean;
  /** Filled in from payslips / EA forms */
  fromIncome?: 'epf' | 'socso';
  /** Given to everyone */
  automatic?: boolean;
  summary: string;
  conditions: Condition[];
  documents: string;
  /** Words in a transaction that make it worth asking about */
  keywords?: string[];
  /** Shown when this figure still needs confirming with HASiL */
  check?: string;
}

export interface TaxBand {
  /** Upper end of the band in RM; null for the top band */
  upTo: number | null;
  /** Percent */
  rate: number;
}

export interface TaxYear {
  year: number;
  status: 'current' | 'proposed';
  note: string;
  checkedOn: string;
  sources: { label: string; url: string }[];
  bands: TaxBand[];
  rebate: { amount: number; maxChargeable: number };
  reliefs: Relief[];
}

const c = (id: string, text: string): Condition => ({ id, text });
const FOR_FAMILY = c('who', 'It was for you, your spouse or your child');
const NOT_REIMBURSED = c('paid', 'You paid for it yourself and nobody paid you back');

const HASIL_RELIEFS = { label: 'HASiL: tax reliefs', url: 'https://www.hasil.gov.my/en/individual/individual-life-cycle/income-declaration/tax-reliefs/' };
const HASIL_RATES = { label: 'HASiL: tax rates', url: 'https://www.hasil.gov.my/en/individual/individual-life-cycle/income-declaration/tax-rate/' };
const PWC = { label: 'PwC Malaysian Tax Booklet 2026/2027', url: 'https://www.pwc.com/my/en/publications/mtb/personal-income-tax.html' };

const RELIEFS_2026: Relief[] = [
  {
    id: 'self', name: 'Individual relief', group: 'Personal', limit: 9000, fixed: true, automatic: true,
    summary: 'Given to every resident taxpayer. Nothing to claim.', conditions: [], documents: 'None',
  },
  {
    id: 'disabled_self', name: 'Disabled individual', group: 'Personal', limit: 7000, fixed: true,
    summary: 'Extra relief if you are registered as disabled.',
    conditions: [c('oku', 'You are registered with JKM as a person with a disability')], documents: 'OKU card',
  },
  {
    id: 'lifestyle', name: 'Lifestyle', group: 'Everyday', limit: 2500,
    summary: 'Books, a computer, smartphone or tablet, and home internet bills.',
    conditions: [
      c('item', 'It is a book or publication, a computer, smartphone or tablet, a home internet bill in your name, or a self-improvement course'),
      c('personal', 'It is for personal use, not for a business'),
      FOR_FAMILY, NOT_REIMBURSED,
    ],
    documents: 'Receipt or internet bill',
    keywords: ['laptop', 'macbook', 'computer', 'pc', 'smartphone', 'iphone', 'ipad', 'tablet', 'bookstore', 'bookshop', 'books', 'kinokuniya', 'mph', 'bookxcess', 'popular book', 'unifi', 'time internet', 'time dotcom', 'maxis fibre', 'fibre', 'broadband', 'kindle', 'all it'],
  },
  {
    id: 'sports', name: 'Sports', group: 'Everyday', limit: 1000,
    summary: 'Sports equipment, gym membership, court hire and competition fees.',
    conditions: [
      c('item', 'It is sports equipment, a gym membership, facility hire, sports training or a competition fee (sports clothes and shoes do not count)'),
      c('who', 'It was for you, your spouse, your child or your parent'), NOT_REIMBURSED,
    ],
    documents: 'Receipt',
    keywords: ['gym', 'fitness', 'decathlon', 'badminton', 'futsal', 'pickleball', 'swimming', 'marathon', 'racket', 'dumbbell'],
  },
  {
    id: 'tourism', name: 'Domestic tourism', group: 'Everyday', limit: 1000,
    summary: 'Entry fees to Malaysian attractions and cultural or arts programmes. A special relief for Visit Malaysia 2026.',
    conditions: [
      c('item', 'It is an entry fee to an attraction, museum, park, or cultural or arts programme in Malaysia (hotels and tour packages do not count)'),
      NOT_REIMBURSED,
    ],
    documents: 'Ticket or receipt',
    keywords: ['zoo', 'aquaria', 'sunway lagoon', 'legoland', 'theme park', 'water park', 'museum', 'muzium', 'national park', 'taman negara', 'bird park', 'escape park'],
  },
  {
    id: 'ev_home', name: 'EV charging, food waste and home CCTV', group: 'Home', limit: 2500,
    summary: 'EV charging equipment, food waste composting or grinding machines, and household CCTV.',
    conditions: [
      c('item', 'It is EV charging equipment or fees, a food waste composter or grinder, or CCTV for your home'),
      c('personal', 'It is not for a business'),
      c('once', 'You have not claimed the same thing too recently (CCTV or a food waste grinder: once every 2 years; a composter: once every 3 years)'),
      NOT_REIMBURSED,
    ],
    documents: 'Receipt', keywords: ['ev charging', 'ev charger', 'chargev', 'gentari', 'composter', 'cctv'],
  },
  {
    id: 'housing_loan_500', name: 'First home loan interest (home up to RM500,000)', group: 'Home', limit: 7000,
    summary: 'Interest on the loan for your first home.',
    conditions: [
      c('first', 'It is your first home and you live in it'),
      c('spa', 'The sale and purchase agreement was signed between 1 Jan 2025 and 31 Dec 2027'),
      c('price', 'The home cost RM500,000 or less'),
      c('norent', 'You do not rent it out'),
    ],
    documents: 'Loan statement showing interest, and the sale and purchase agreement',
  },
  {
    id: 'housing_loan_750', name: 'First home loan interest (home RM500,001 to RM750,000)', group: 'Home', limit: 5000,
    summary: 'Interest on the loan for your first home.',
    conditions: [
      c('first', 'It is your first home and you live in it'),
      c('spa', 'The sale and purchase agreement was signed between 1 Jan 2025 and 31 Dec 2027'),
      c('price', 'The home cost between RM500,001 and RM750,000'),
      c('norent', 'You do not rent it out'),
    ],
    documents: 'Loan statement showing interest, and the sale and purchase agreement',
  },
  {
    id: 'medical', name: 'Medical expenses', group: 'Medical', limit: 10000,
    summary: 'Serious disease and fertility treatment. Dental, check-ups and vaccines have their own smaller limits inside this one. Ordinary clinic visits do not count.',
    conditions: [
      c('item', 'It was treatment for a serious disease, or fertility treatment'),
      c('cert', 'A registered doctor certified it'),
      FOR_FAMILY, NOT_REIMBURSED,
    ],
    documents: 'Receipt and doctor\'s certification',
  },
  {
    id: 'dental', name: 'Dental treatment', group: 'Medical', limit: 1000, parent: 'medical',
    summary: 'Dental examination and treatment. Cosmetic work such as whitening does not count.',
    conditions: [
      c('item', 'It was a dental check or treatment, not cosmetic work'),
      c('dentist', 'It was done by a registered dentist'),
      FOR_FAMILY, NOT_REIMBURSED,
    ],
    documents: 'Receipt from the dentist', keywords: ['dental', 'dentist', 'pergigian', 'orthodontic', 'braces'],
  },
  {
    id: 'checkup', name: 'Medical check-up', group: 'Medical', limit: 1000, parent: 'medical',
    summary: 'Full medical check-up, disease screening, mental health consultation and self-test devices.',
    conditions: [
      c('item', 'It was a full check-up, a disease detection test, a mental health consultation or a self-health-monitoring device (not an ordinary clinic visit)'),
      FOR_FAMILY, NOT_REIMBURSED,
    ],
    documents: 'Receipt', keywords: ['health screening', 'medical check', 'medical checkup', 'pathlab', 'bp healthcare', 'blood test', 'psychologist', 'psychiatrist', 'counselling'],
  },
  {
    id: 'vaccination', name: 'Vaccination', group: 'Medical', limit: 1000, parent: 'medical',
    summary: 'Vaccines registered in Malaysia.',
    conditions: [c('item', 'It was a vaccine approved in Malaysia (NPRA)'), FOR_FAMILY, NOT_REIMBURSED],
    documents: 'Receipt', keywords: ['vaccine', 'vaccination', 'vaksin'],
  },
  {
    id: 'child_learning', name: 'Child with a learning disability', group: 'Medical', limit: 10000, parent: 'medical',
    summary: 'Assessment, early intervention and rehabilitation for a child aged 18 or under.',
    conditions: [c('item', 'It was for assessment, early intervention or rehabilitation'), c('child', 'It was for your child aged 18 or under'), NOT_REIMBURSED],
    documents: 'Receipt and practitioner\'s report',
  },
  {
    id: 'parents_medical', name: 'Parents\' and grandparents\' medical care', group: 'Family', limit: 8000,
    summary: 'Medical treatment, dental, special needs and carer expenses for parents or grandparents.',
    conditions: [
      c('who', 'It was for your parent or grandparent who lives in Malaysia'),
      c('cert', 'A registered doctor certified the condition or treatment'),
      NOT_REIMBURSED,
    ],
    documents: 'Receipt and doctor\'s certification',
  },
  {
    id: 'parents_checkup', name: 'Parents\' and grandparents\' check-up or vaccine', group: 'Family', limit: 1000, parent: 'parents_medical',
    summary: 'Full medical check-up and vaccination for parents or grandparents.',
    conditions: [c('who', 'It was for your parent or grandparent who lives in Malaysia'), NOT_REIMBURSED],
    documents: 'Receipt',
  },
  {
    id: 'disabled_equipment', name: 'Equipment for a disabled person', group: 'Medical', limit: 6000,
    summary: 'Basic supporting equipment for yourself, spouse, child or parent.',
    conditions: [c('item', 'It is basic supporting equipment for a disabled person'), c('who', 'It is for you, your spouse, child or parent'), NOT_REIMBURSED],
    documents: 'Receipt and OKU card',
  },
  {
    id: 'education', name: 'Your own education fees', group: 'Education', limit: 7000,
    summary: 'Course fees for yourself. Below master\'s level, only certain fields count.',
    conditions: [
      c('self', 'The fees are for your own course'),
      c('field', 'It is a master\'s or PhD, or a course in law, accounting, Islamic finance, or a technical, vocational, industrial, scientific or technology field'),
      c('institution', 'The institution or professional body is recognised by the Malaysian government'),
      c('paid', 'You paid the fees yourself (not a sponsor or scholarship)'),
    ],
    documents: 'Fee receipt', keywords: ['tuition fee', 'university', 'universiti', 'college fee', 'course fee', 'semester fee', 'exam fee'],
  },
  {
    id: 'education_skills', name: 'Upskilling courses', group: 'Education', limit: 2000, parent: 'education',
    summary: 'Upskilling or self-enhancement courses. Counts inside the education limit.',
    conditions: [
      c('self', 'The course was for you'),
      c('approved', 'The course is recognised by the Department of Skills Development'),
      NOT_REIMBURSED,
    ],
    documents: 'Fee receipt', keywords: ['certification', 'bootcamp', 'training course', 'workshop'],
  },
  {
    id: 'epf', name: 'EPF contributions', group: 'Savings and insurance', limit: 4000, fromIncome: 'epf',
    summary: 'Your own share of EPF, filled in from your payslips or EA form.',
    conditions: [c('own', 'It is your own contribution, not your employer\'s, and is not already in your income records here')],
    documents: 'EA form or EPF statement',
  },
  {
    id: 'life_insurance', name: 'Life insurance or voluntary EPF', group: 'Savings and insurance', limit: 3000,
    summary: 'Life insurance or family takaful premiums, or voluntary EPF contributions.',
    conditions: [
      c('item', 'It is a life insurance or family takaful premium, or a voluntary EPF contribution'),
      c('who', 'The policy covers you, your spouse or your child'),
      NOT_REIMBURSED,
    ],
    documents: 'Yearly premium statement', keywords: ['prudential', 'great eastern', 'aia', 'allianz life', 'etiqa', 'takaful', 'life insurance', 'manulife', 'hong leong assurance'],
  },
  {
    id: 'medical_insurance', name: 'Education and medical insurance', group: 'Savings and insurance', limit: 4000,
    summary: 'Premiums for medical or education insurance.',
    conditions: [c('item', 'It is a medical or education insurance premium (not car, travel or life cover)'), FOR_FAMILY, NOT_REIMBURSED],
    documents: 'Yearly premium statement', keywords: ['medical insurance', 'medical card', 'health insurance', 'dental insurance', 'education insurance'],
  },
  {
    id: 'prs', name: 'Private Retirement Scheme (PRS)', group: 'Savings and insurance', limit: 3000,
    summary: 'PRS contributions and deferred annuity premiums.',
    conditions: [c('item', 'It is a contribution to an approved PRS fund or a deferred annuity premium'), c('self', 'The account is yours')],
    documents: 'PRS yearly statement', keywords: ['prs', 'private retirement', 'deferred annuity'],
  },
  {
    id: 'socso', name: 'SOCSO and EIS', group: 'Savings and insurance', limit: 350, fromIncome: 'socso',
    summary: 'Your own share, filled in from your payslips or EA form.',
    conditions: [c('own', 'It is your own contribution and is not already in your income records here')], documents: 'EA form',
  },
  {
    id: 'sspn', name: 'SSPN savings', group: 'Savings and insurance', limit: 8000,
    summary: 'Net SSPN deposits for your child: deposits minus withdrawals in the year.',
    conditions: [c('child', 'The account is for your child'), c('net', 'The amount is deposits minus withdrawals made this year')],
    documents: 'SSPN statement', keywords: ['sspn'],
  },
  {
    id: 'spouse', name: 'Spouse', group: 'Family', limit: 4000, fixed: true,
    summary: 'For a spouse with no income or jointly assessed under your name, or alimony paid to a former wife.',
    conditions: [c('income', 'Your spouse has no income or is jointly assessed under your name, or you paid alimony to a former wife')], documents: 'Marriage certificate',
  },
  {
    id: 'disabled_spouse', name: 'Disabled spouse', group: 'Family', limit: 6000, fixed: true,
    summary: 'Extra relief for a disabled spouse.', conditions: [c('oku', 'Your spouse is registered with JKM as disabled')], documents: 'OKU card',
  },
  {
    id: 'child', name: 'Child', group: 'Family', limit: 2000, fixed: true, perClaim: true,
    summary: 'Add one claim for each unmarried child under 18, or 18 and over in full-time education below diploma level.',
    conditions: [c('age', 'The child is unmarried and under 18, or 18 and over in full-time education'), c('split', 'Your spouse is not claiming the same child')],
    documents: 'Birth certificate',
  },
  {
    id: 'child_study', name: 'Child in higher education', group: 'Family', limit: 8000, fixed: true, perClaim: true,
    summary: 'For each unmarried child aged 18 or over studying for a diploma (in Malaysia) or a degree.',
    conditions: [c('study', 'The child is unmarried, 18 or over, and studying full-time for a recognised diploma in Malaysia or a degree'), c('split', 'Your spouse is not claiming the same child')],
    documents: 'Birth certificate and enrolment letter',
  },
  {
    id: 'child_disabled', name: 'Disabled child', group: 'Family', limit: 8000, fixed: true, perClaim: true,
    summary: 'For each unmarried disabled child.',
    conditions: [c('oku', 'The child is unmarried and registered with JKM as disabled'), c('split', 'Your spouse is not claiming the same child')], documents: 'Birth certificate and OKU card',
  },
  {
    id: 'child_disabled_study', name: 'Disabled child in higher education', group: 'Family', limit: 8000, fixed: true, perClaim: true,
    summary: 'Extra relief on top of the disabled child relief, if the child is studying at diploma level or above.',
    conditions: [c('study', 'The disabled child is unmarried, 18 or over, and studying for a recognised diploma in Malaysia or a degree'), c('split', 'Your spouse is not claiming the same child')], documents: 'OKU card and enrolment letter',
  },
  {
    id: 'childcare', name: 'Childcare and kindergarten', group: 'Family', limit: 3000,
    summary: 'Fees for a registered childcare centre, kindergarten, daycare or transit centre.',
    conditions: [c('registered', 'The centre or kindergarten is registered'), c('age', 'The child is aged 12 or under'), c('split', 'Your spouse is not claiming the same fees')],
    documents: 'Fee receipt', keywords: ['tadika', 'taska', 'kindergarten', 'childcare', 'daycare'],
  },
  {
    id: 'breastfeeding', name: 'Breastfeeding equipment', group: 'Family', limit: 1000,
    summary: 'For working mothers with a child aged 2 or under. Once every two years.',
    conditions: [c('mother', 'You are a working mother and the child is aged 2 or under'), c('once', 'You did not claim this last year'), NOT_REIMBURSED],
    documents: 'Receipt', keywords: ['breast pump'],
  },
];

function adjust(base: Relief[], changes: Record<string, Partial<Relief> | null>, added: Relief[] = []): Relief[] {
  return [...base.filter((r) => changes[r.id] !== null).map((r) => ({ ...r, ...(changes[r.id] ?? {}) })), ...added];
}

const BANDS_2025: TaxBand[] = [
  { upTo: 5_000, rate: 0 }, { upTo: 20_000, rate: 1 }, { upTo: 35_000, rate: 3 }, { upTo: 50_000, rate: 6 },
  { upTo: 70_000, rate: 11 }, { upTo: 100_000, rate: 19 }, { upTo: 400_000, rate: 25 }, { upTo: 600_000, rate: 26 },
  { upTo: 2_000_000, rate: 28 }, { upTo: null, rate: 30 },
];

const REBATE = { amount: 400, maxChargeable: 35_000 };

export const TAX_YEARS: TaxYear[] = [
  {
    year: 2025, status: 'current', checkedOn: '2026-12-25',
    note: 'Relief limits are from HASiL\'s YA 2025 list (updated 26 June 2026). Tax rates were compared with published guides, so check them on HASiL\'s site before you file.',
    sources: [HASIL_RELIEFS, HASIL_RATES, PWC], bands: BANDS_2025, rebate: REBATE,
    reliefs: adjust(RELIEFS_2026, {
      tourism: null,
      vaccination: {
        summary: 'Certain vaccines only. The wider list starts in YA 2026.',
        conditions: [c('item', 'It was one of the vaccines HASiL listed for YA 2025'), FOR_FAMILY, NOT_REIMBURSED],
      },
      parents_checkup: { name: 'Parents\' and grandparents\' check-up', summary: 'Full medical check-up for parents or grandparents.' },
      life_insurance: {
        conditions: [
          c('item', 'It is a life insurance or family takaful premium, or a voluntary EPF contribution'),
          c('who', 'The policy covers you or your spouse (children count from YA 2026)'), NOT_REIMBURSED,
        ],
      },
      childcare: {
        summary: 'Fees for a registered childcare centre or kindergarten.',
        conditions: [c('registered', 'The centre or kindergarten is registered'), c('age', 'The child is aged 6 or under'), c('split', 'Your spouse is not claiming the same fees')],
      },
      child_learning: { limit: 6000 },
      ev_home: { name: 'EV charging and food waste composting', summary: 'EV charging equipment and food waste composting machines.',
        conditions: [c('item', 'It is EV charging equipment or fees, or a food waste composting machine for your home'), c('personal', 'It is not for a business'), NOT_REIMBURSED],
        keywords: ['ev charging', 'ev charger', 'chargev', 'gentari', 'composter'] },
    }),
  },
  {
    year: 2026, status: 'current', checkedOn: '2026-12-25',
    note: 'Relief limits are from HASiL\'s YA 2026 summary (updated 23 December 2026). Tax rates were compared with published guides, so check them on HASiL\'s site before you file.',
    sources: [HASIL_RELIEFS, HASIL_RATES, PWC], bands: BANDS_2025, rebate: REBATE, reliefs: RELIEFS_2026,
  },
  {
    year: 2027, status: 'proposed', checkedOn: '2026-12-25',
    note: 'Based on Budget 2027, which was still a proposal when this was written. Limits may change once it becomes law.',
    sources: [
      HASIL_RELIEFS, PWC,
      { label: 'NST: 2027 Budget', url: 'https://www.nst.com.my/amp/news/nation/2026/10/1551482/2027-budget-govt-raises-personal-tax-relief-rm12000-cuts-tax-rates-m40' },
      { label: 'CCNG: Budget 2027 personal reliefs', url: 'https://www.ccng.com.my/blog/2026-11-18-budget-2027-personal-tax-relief/' },
    ],
    bands: [
      { upTo: 5_000, rate: 0 }, { upTo: 20_000, rate: 1 }, { upTo: 35_000, rate: 3 }, { upTo: 50_000, rate: 6 },
      { upTo: 70_000, rate: 11 }, { upTo: 100_000, rate: 18 }, { upTo: 150_000, rate: 24 }, { upTo: 400_000, rate: 25 },
      { upTo: 600_000, rate: 26 }, { upTo: 1_000_000, rate: 28 }, { upTo: null, rate: 30 },
    ],
    rebate: REBATE,
    reliefs: adjust(RELIEFS_2026, {
      self: { limit: 12000 },
      // Introduced for Visit Malaysia 2026 only
      tourism: null,
      lifestyle: {
        summary: 'Books, a computer, smartphone or tablet, home internet, AI subscriptions, and adopting or vaccinating a pet.',
        conditions: [
          c('item', 'It is a book or publication, a computer, smartphone or tablet, a home internet bill in your name, an AI subscription, or a pet adoption, vaccination or sterilisation from a registered shelter or vet'),
          c('personal', 'It is for personal use, not for a business'), FOR_FAMILY, NOT_REIMBURSED,
        ],
        keywords: [...RELIEFS_2026.find((r) => r.id === 'lifestyle')!.keywords!, 'chatgpt', 'openai', 'claude', 'anthropic', 'gemini', 'veterinary', 'vet'],
        check: 'Which AI subscriptions count has not been confirmed.',
      },
      education_skills: { limit: 7000, check: 'Moved into the main education limit under Budget 2027. Details not confirmed.' },
    }, [{
      id: 'postnatal', name: 'Postnatal care', group: 'Family', limit: 3000,
      summary: 'Postnatal care from a care centre or qualified person.',
      conditions: [c('item', 'It was postnatal care from a care centre or qualified person'), NOT_REIMBURSED],
      documents: 'Receipt', keywords: ['confinement', 'postnatal'], check: 'New proposal in Budget 2027. Details not confirmed.',
    }]),
  },
];

export function getTaxYear(year: number): TaxYear | undefined {
  return TAX_YEARS.find((y) => y.year === year);
}

export function getRelief(year: number, reliefId: string): Relief | undefined {
  return getTaxYear(year)?.reliefs.find((r) => r.id === reliefId);
}
