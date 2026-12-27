import type { Config } from "tailwindcss";

// all in fixtures is set to tailwind v3 as interims solutions

const config: Config = {
    darkMode: ["class"],
    content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
  	extend: {
  		fontFamily: {
  			// Inter, loaded by next/font in app/layout.tsx. The app had no
  			// typeface of its own and fell through to whatever the device
  			// happened to have, which is the loudest difference between an app
  			// that looks designed and one that does not.
  			sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
  			serif: ['Georgia', 'ui-serif', 'serif'],
  		},
  		colors: {
  			// ── Theme-aware accent scales ──────────────────────────────────────
  			// These were fixed hex values, tuned by eye against the dark theme.
  			// In light mode that made them unreadable: measuring every text node
  			// on the home page found 40 of 120 below the 4.5:1 contrast floor,
  			// and every single price sat at 2.12:1 — brass on white. The price
  			// is the most important text in a shop.
  			//
  			// Each step now reads a CSS variable that app/globals.css defines
  			// per theme, so one definition serves both: luminous on charcoal,
  			// deepened on paper. The `<alpha-value>` placeholder keeps opacity
  			// utilities such as `bg-amber-400/10` working.
  			//
  			// Steps 400 and 500 carry ~95% of all usage; the rest stay fixed.
  			amber: {
  				50:  '#faf6ec',
  				100: '#f3ecd6',
  				200: '#e9dcb2',
  				300: 'hsl(var(--c-amber-300) / <alpha-value>)',
  				400: 'hsl(var(--c-amber-400) / <alpha-value>)',
  				500: 'hsl(var(--c-amber-500) / <alpha-value>)',
  				600: 'hsl(var(--c-amber-600) / <alpha-value>)',
  				700: '#8f7016',
  				800: '#6d551a',
  				900: '#5a4719',
  				950: '#33270c',
  			},
  			emerald: {
  				400: 'hsl(var(--c-emerald-400) / <alpha-value>)',
  				500: 'hsl(var(--c-emerald-500) / <alpha-value>)',
  				600: 'hsl(var(--c-emerald-600) / <alpha-value>)',
  			},
  			teal: {
  				400: 'hsl(var(--c-teal-400) / <alpha-value>)',
  				500: 'hsl(var(--c-teal-500) / <alpha-value>)',
  			},
  			cyan: {
  				400: 'hsl(var(--c-cyan-400) / <alpha-value>)',
  				500: 'hsl(var(--c-cyan-500) / <alpha-value>)',
  			},
  			red: {
  				400: 'hsl(var(--c-red-400) / <alpha-value>)',
  				500: 'hsl(var(--c-red-500) / <alpha-value>)',
  				600: 'hsl(var(--c-red-600) / <alpha-value>)',
  			},
  			// Blue read as a foreign accent against verdigris + brass, so it was
  			// once remapped to a periwinkle that stood for Pi identity. That is
  			// exactly what Pi's trademark guidance rules out — "please do NOT use
  			// Pi Network's brand color palettes in building your app's design" —
  			// and the shade it landed on, #7c68f0, sat a few degrees of hue from
  			// Pi's own #7d3cff. With 115 `blue-*` utilities across the app, every
  			// badge, icon and info panel wearing it was quietly dressing Dabia in
  			// Pi's colours.
  			//
  			// It is now a steel azure: cool enough to still read as "information"
  			// beside brass and verdigris, far enough from violet that nobody
  			// mistakes it for Pi branding. Changing the scale fixes all 115 call
  			// sites at once, which is why the remap lives here and not in markup.
  			blue: {
  				50:  '#eef4f9',
  				100: '#dbe8f3',
  				200: '#bcd4e8',
  				300: 'hsl(var(--c-blue-300) / <alpha-value>)',
  				400: 'hsl(var(--c-blue-400) / <alpha-value>)',
  				500: 'hsl(var(--c-blue-500) / <alpha-value>)',
  				600: 'hsl(var(--c-blue-600) / <alpha-value>)',
  				700: '#284f6f',
  				800: '#24425b',
  				900: '#22384d',
  				950: '#152433',
  			},
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))'
  			},
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			chart: {
  				'1': 'hsl(var(--chart-1))',
  				'2': 'hsl(var(--chart-2))',
  				'3': 'hsl(var(--chart-3))',
  				'4': 'hsl(var(--chart-4))',
  				'5': 'hsl(var(--chart-5))'
  			},
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				accent: 'hsl(var(--sidebar-accent))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))'
  			}
  		},
  		borderRadius: {
  			lg: 'var(--radius)',
  			md: 'calc(var(--radius) - 2px)',
  			sm: 'calc(var(--radius) - 4px)'
  		},
  		keyframes: {
  			'accordion-down': {
  				from: {
  					height: '0'
  				},
  				to: {
  					height: 'var(--radix-accordion-content-height)'
  				}
  			},
  			'accordion-up': {
  				from: {
  					height: 'var(--radix-accordion-content-height)'
  				},
  				to: {
  					height: '0'
  				}
  			}
  		},
  		animation: {
  			'accordion-down': 'accordion-down 0.2s ease-out',
  			'accordion-up': 'accordion-up 0.2s ease-out'
  		}
  	}
  },
  plugins: [require("tailwindcss-animate")],
};
export default config;
