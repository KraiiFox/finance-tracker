declare const DEFAULT_CATEGORIES: ({
    name: string;
    icon: string;
    color: string;
    type: "expense";
} | {
    name: string;
    icon: string;
    color: string;
    type: "income";
} | {
    name: string;
    icon: string;
    color: string;
    type: "both";
})[];
export declare function seedDefaultUser(username: string, password: string): Promise<{
    id: string;
    username: string;
    passwordHash: string;
    email: string | null;
    displayName: string;
    createdAt: string;
    updatedAt: string;
} | {
    id: string;
    username: string;
}>;
export { DEFAULT_CATEGORIES };
//# sourceMappingURL=seed.d.ts.map