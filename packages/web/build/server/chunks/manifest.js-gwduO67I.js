const manifest = (() => {
function __memo(fn) {
	let value;
	return () => value ??= (value = fn());
}

return {
	appDir: "_app",
	appPath: "_app",
	assets: new Set([]),
	mimeTypes: {},
	_: {
		client: {start:"_app/immutable/entry/start.CZ93q3Ud.js",app:"_app/immutable/entry/app.C7kGml3y.js",imports:["_app/immutable/entry/start.CZ93q3Ud.js","_app/immutable/chunks/nGy-dEpu.js","_app/immutable/chunks/DpB_vpmV.js","_app/immutable/chunks/B8xawBOG.js","_app/immutable/chunks/acceTZLy.js","_app/immutable/entry/app.C7kGml3y.js","_app/immutable/chunks/DpB_vpmV.js","_app/immutable/chunks/BTh0OSSP.js","_app/immutable/chunks/BUchRJRB.js","_app/immutable/chunks/acceTZLy.js","_app/immutable/chunks/DjKFrBfo.js","_app/immutable/chunks/DUmn92lT.js","_app/immutable/chunks/B2P2tkbR.js","_app/immutable/chunks/CanI6XFV.js","_app/immutable/chunks/rBgKghh8.js"],stylesheets:[],fonts:[],uses_env_dynamic_public:false},
		nodes: [
			__memo(() => import('./nodes/0.js-DH3mLQfE.js')),
			__memo(() => import('./nodes/1.js-CLas1wxe.js')),
			__memo(() => import('./nodes/2.js-pzSHEH3u.js')),
			__memo(() => import('./nodes/3.js-BuysedLi.js')),
			__memo(() => import('./nodes/4.js-Cf5eZ30W.js')),
			__memo(() => import('./nodes/5.js-DDOuVtLT.js')),
			__memo(() => import('./nodes/6.js-D5YiDcbb.js')),
			__memo(() => import('./nodes/7.js-Bz4jeatZ.js')),
			__memo(() => import('./nodes/8.js-D84pZv3_.js')),
			__memo(() => import('./nodes/9.js-CUPBMmVF.js')),
			__memo(() => import('./nodes/10.js-aDXvv00r.js')),
			__memo(() => import('./nodes/11.js-BjkEGh11.js')),
			__memo(() => import('./nodes/12.js-B0u2O-6d.js')),
			__memo(() => import('./nodes/13.js-Dvt77yRT.js')),
			__memo(() => import('./nodes/14.js-Ydw2pngR.js')),
			__memo(() => import('./nodes/15.js-CZBYbBm1.js')),
			__memo(() => import('./nodes/16.js-ZhnocPen.js')),
			__memo(() => import('./nodes/17.js-ByxdqQKE.js'))
		],
		remotes: {
			
		},
		routes: [
			{
				id: "/",
				pattern: /^\/$/,
				params: [],
				page: { layouts: [0,], errors: [1,], leaf: 4 },
				endpoint: null
			},
			{
				id: "/(app)/ai",
				pattern: /^\/ai\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 5 },
				endpoint: null
			},
			{
				id: "/(app)/automations",
				pattern: /^\/automations\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 6 },
				endpoint: null
			},
			{
				id: "/(app)/bills",
				pattern: /^\/bills\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 7 },
				endpoint: null
			},
			{
				id: "/(app)/budgets",
				pattern: /^\/budgets\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 8 },
				endpoint: null
			},
			{
				id: "/(app)/categories",
				pattern: /^\/categories\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 9 },
				endpoint: null
			},
			{
				id: "/(app)/dashboard",
				pattern: /^\/dashboard\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 10 },
				endpoint: null
			},
			{
				id: "/(app)/export",
				pattern: /^\/export\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 11 },
				endpoint: null
			},
			{
				id: "/(auth)/login",
				pattern: /^\/login\/?$/,
				params: [],
				page: { layouts: [0,3,], errors: [1,,], leaf: 16 },
				endpoint: null
			},
			{
				id: "/(auth)/register",
				pattern: /^\/register\/?$/,
				params: [],
				page: { layouts: [0,3,], errors: [1,,], leaf: 17 },
				endpoint: null
			},
			{
				id: "/(app)/rules",
				pattern: /^\/rules\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 12 },
				endpoint: null
			},
			{
				id: "/(app)/settings",
				pattern: /^\/settings\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 13 },
				endpoint: null
			},
			{
				id: "/(app)/tax",
				pattern: /^\/tax\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 14 },
				endpoint: null
			},
			{
				id: "/(app)/transactions",
				pattern: /^\/transactions\/?$/,
				params: [],
				page: { layouts: [0,2,], errors: [1,,], leaf: 15 },
				endpoint: null
			}
		],
		prerendered_routes: new Set([]),
		matchers: async () => {
			
			return {  };
		},
		server_assets: {}
	}
}
})();

export { manifest as m };
//# sourceMappingURL=manifest.js-gwduO67I.js.map
