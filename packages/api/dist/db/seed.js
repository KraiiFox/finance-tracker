import { nanoid } from 'nanoid';
import argon2 from 'argon2';
import { db } from './index.js';
import { users, categories, settings, transactions, recurringBills, budgets } from './schema.js';
import { eq } from 'drizzle-orm';
const DEFAULT_CATEGORIES = [
    { name: 'Housing', icon: 'home', color: '#6366F1', type: 'expense' },
    { name: 'Food & Dining', icon: 'utensils', color: '#F59E0B', type: 'expense' },
    { name: 'Transportation', icon: 'car', color: '#3B82F6', type: 'expense' },
    { name: 'Healthcare', icon: 'heart-pulse', color: '#EF4444', type: 'expense' },
    { name: 'Entertainment', icon: 'clapperboard', color: '#8B5CF6', type: 'expense' },
    { name: 'Shopping', icon: 'shopping-bag', color: '#EC4899', type: 'expense' },
    { name: 'Utilities', icon: 'zap', color: '#14B8A6', type: 'expense' },
    { name: 'Subscriptions', icon: 'repeat', color: '#0EA5E9', type: 'expense' },
    { name: 'Education', icon: 'book-open', color: '#84CC16', type: 'expense' },
    { name: 'Travel', icon: 'plane', color: '#F97316', type: 'expense' },
    { name: 'Salary', icon: 'briefcase', color: '#10B981', type: 'income' },
    { name: 'Freelance', icon: 'laptop', color: '#22D3EE', type: 'income' },
    { name: 'Investment', icon: 'trending-up', color: '#34D399', type: 'income' },
    { name: 'Other Income', icon: 'plus-circle', color: '#6EE7B7', type: 'income' },
    { name: 'Other', icon: 'circle-ellipsis', color: '#9CA3AF', type: 'both' },
];
export async function seedDefaultUser(username, password) {
    const existing = db.select().from(users).where(eq(users.username, username)).get();
    if (existing) {
        console.log(`User "${username}" already exists, skipping seed.`);
        return existing;
    }
    const nowStr = new Date().toISOString();
    const userId = nanoid();
    const passwordHash = await argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 4,
    });
    db.insert(users).values({
        id: userId,
        username,
        passwordHash,
        displayName: 'Admin User',
        createdAt: nowStr,
        updatedAt: nowStr,
    }).run();
    // Default settings
    db.insert(settings).values({
        id: nanoid(),
        userId,
        updatedAt: nowStr,
    }).run();
    // Default categories map
    const catMap = new Map();
    for (const cat of DEFAULT_CATEGORIES) {
        const id = nanoid();
        catMap.set(cat.name, id);
        db.insert(categories).values({
            id,
            userId,
            ...cat,
            createdAt: nowStr,
        }).run();
    }
    // Sample transactions over past 3 months
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const formatOffsetDate = (daysAgo) => {
        const d = new Date();
        d.setDate(d.getDate() - daysAgo);
        return d.toISOString().slice(0, 10);
    };
    const sampleTx = [
        { type: 'income', amount: 6500, description: 'Monthly Salary Paycheck', date: formatOffsetDate(1), cat: 'Salary', tags: ['salary', 'work'] },
        { type: 'expense', amount: 1850, description: 'Apartment Rent Payment', date: formatOffsetDate(2), cat: 'Housing', tags: ['rent', 'fixed'] },
        { type: 'expense', amount: 142.50, description: 'Whole Foods Market Groceries', date: formatOffsetDate(3), cat: 'Food & Dining', tags: ['groceries'] },
        { type: 'expense', amount: 65.00, description: 'Gasoline Station Fillup', date: formatOffsetDate(4), cat: 'Transportation', tags: ['fuel'] },
        { type: 'expense', amount: 15.99, description: 'Netflix Premium Subscription', date: formatOffsetDate(5), cat: 'Subscriptions', tags: ['entertainment'] },
        { type: 'income', amount: 1200, description: 'Freelance Frontend Consulting', date: formatOffsetDate(10), cat: 'Freelance', tags: ['freelance'] },
        { type: 'expense', amount: 84.20, description: 'Electric & Utility Bill', date: formatOffsetDate(12), cat: 'Utilities', tags: ['utilities'] },
        { type: 'expense', amount: 110.00, description: 'Dinner at Italian Bistro', date: formatOffsetDate(14), cat: 'Food & Dining', tags: ['dining'] },
        { type: 'expense', amount: 450.00, description: 'CPA Tax Preparation & Filing Fee', date: formatOffsetDate(8), cat: 'Services', tags: ['#tax', 'deductible'] },
        { type: 'expense', amount: 1299.00, description: 'Apple MacBook Work Laptop (Business)', date: formatOffsetDate(15), cat: 'Electronics', tags: ['#business', '#work', 'deductible'] },
        { type: 'expense', amount: 350.00, description: 'Annual Health & Dental Insurance Premium', date: formatOffsetDate(18), cat: 'Healthcare', tags: ['#tax', 'health'] },
        { type: 'expense', amount: 240.00, description: 'AWS Cloud Hosting Subscriptions', date: formatOffsetDate(22), cat: 'Subscriptions', tags: ['#business', '#work'] },
        { type: 'income', amount: 6500, description: 'Monthly Salary Paycheck', date: formatOffsetDate(31), cat: 'Salary', tags: ['salary'] },
        { type: 'expense', amount: 1850, description: 'Apartment Rent Payment', date: formatOffsetDate(32), cat: 'Housing', tags: ['rent'] },
        { type: 'expense', amount: 230.00, description: 'New Running Shoes', date: formatOffsetDate(35), cat: 'Shopping', tags: ['apparel'] },
        { type: 'income', amount: 6500, description: 'Monthly Salary Paycheck', date: formatOffsetDate(61), cat: 'Salary', tags: ['salary'] },
        { type: 'expense', amount: 1850, description: 'Apartment Rent Payment', date: formatOffsetDate(62), cat: 'Housing', tags: ['rent'] },
    ];
    for (const t of sampleTx) {
        db.insert(transactions).values({
            id: nanoid(),
            userId,
            categoryId: catMap.get(t.cat) ?? null,
            type: t.type,
            amount: t.amount,
            currency: 'USD',
            description: t.description,
            date: t.date,
            tags: JSON.stringify(t.tags),
            createdAt: nowStr,
            updatedAt: nowStr,
        }).run();
    }
    // Sample recurring bills
    const sampleBills = [
        { name: 'Apartment Rent', amount: 1850, frequency: 'monthly', nextDueDate: formatOffsetDate(-5), cat: 'Housing', autoLog: true },
        { name: 'Netflix Subscription', amount: 15.99, frequency: 'monthly', nextDueDate: formatOffsetDate(-2), cat: 'Subscriptions', autoLog: true },
        { name: 'Electric & Power', amount: 95.00, frequency: 'monthly', nextDueDate: formatOffsetDate(-10), cat: 'Utilities', autoLog: false },
        { name: 'Gym Membership', amount: 49.00, frequency: 'monthly', nextDueDate: formatOffsetDate(-15), cat: 'Healthcare', autoLog: false },
    ];
    for (const b of sampleBills) {
        db.insert(recurringBills).values({
            id: nanoid(),
            userId,
            categoryId: catMap.get(b.cat) ?? null,
            name: b.name,
            amount: b.amount,
            currency: 'USD',
            frequency: b.frequency,
            nextDueDate: b.nextDueDate,
            isActive: true,
            autoLog: b.autoLog,
            createdAt: nowStr,
            updatedAt: nowStr,
        }).run();
    }
    // Sample budgets
    const sampleBudgets = [
        { name: 'Food & Dining Budget', amount: 600, period: 'monthly', cat: 'Food & Dining' },
        { name: 'Shopping & Entertainment', amount: 400, period: 'monthly', cat: 'Shopping' },
        { name: 'Utilities Budget', amount: 200, period: 'monthly', cat: 'Utilities' },
    ];
    for (const bg of sampleBudgets) {
        db.insert(budgets).values({
            id: nanoid(),
            userId,
            categoryId: catMap.get(bg.cat) ?? null,
            name: bg.name,
            amount: bg.amount,
            period: bg.period,
            startDate: `${todayStr.slice(0, 7)}-01`,
            isActive: true,
            createdAt: nowStr,
            updatedAt: nowStr,
        }).run();
    }
    console.log(`✓ User "${username}" created with default categories, sample transactions, bills, and budgets.`);
    return { id: userId, username };
}
export { DEFAULT_CATEGORIES };
//# sourceMappingURL=seed.js.map