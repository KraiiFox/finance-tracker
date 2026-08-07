
// this file is generated — do not edit it


declare module "svelte/elements" {
	export interface HTMLAttributes<T> {
		'data-sveltekit-keepfocus'?: true | '' | 'off' | undefined | null;
		'data-sveltekit-noscroll'?: true | '' | 'off' | undefined | null;
		'data-sveltekit-preload-code'?:
			| true
			| ''
			| 'eager'
			| 'viewport'
			| 'hover'
			| 'tap'
			| 'off'
			| undefined
			| null;
		'data-sveltekit-preload-data'?: true | '' | 'hover' | 'tap' | 'off' | undefined | null;
		'data-sveltekit-reload'?: true | '' | 'off' | undefined | null;
		'data-sveltekit-replacestate'?: true | '' | 'off' | undefined | null;
	}
}

export {};


declare module "$app/types" {
	type MatcherParam<M> = M extends (param : string) => param is (infer U extends string) ? U : string;

	export interface AppTypes {
		RouteId(): "/(auth)" | "/(app)" | "/" | "/(app)/ai" | "/(app)/automations" | "/(app)/bills" | "/(app)/budgets" | "/(app)/categories" | "/(app)/dashboard" | "/(app)/export" | "/(auth)/login" | "/(auth)/register" | "/(app)/rules" | "/(app)/settings" | "/(app)/tax" | "/(app)/transactions";
		RouteParams(): {
			
		};
		LayoutParams(): {
			"/(auth)": Record<string, never>;
			"/(app)": Record<string, never>;
			"/": Record<string, never>;
			"/(app)/ai": Record<string, never>;
			"/(app)/automations": Record<string, never>;
			"/(app)/bills": Record<string, never>;
			"/(app)/budgets": Record<string, never>;
			"/(app)/categories": Record<string, never>;
			"/(app)/dashboard": Record<string, never>;
			"/(app)/export": Record<string, never>;
			"/(auth)/login": Record<string, never>;
			"/(auth)/register": Record<string, never>;
			"/(app)/rules": Record<string, never>;
			"/(app)/settings": Record<string, never>;
			"/(app)/tax": Record<string, never>;
			"/(app)/transactions": Record<string, never>
		};
		Pathname(): "/" | "/ai" | "/automations" | "/bills" | "/budgets" | "/categories" | "/dashboard" | "/export" | "/login" | "/register" | "/rules" | "/settings" | "/tax" | "/transactions";
		ResolvedPathname(): `${"" | `/${string}`}${ReturnType<AppTypes['Pathname']>}`;
		Asset(): string & {};
	}
}