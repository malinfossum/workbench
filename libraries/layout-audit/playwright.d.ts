import type { Page } from "@playwright/test"

export const CONTRACTS: Contract[]

export function validateKnown(known: KnownViolation[]): void

export function unreachableKnown(known: KnownViolation[], paths: LayoutPath[], locales: string[], colorSchemes?: ColorScheme[]): KnownViolation[]

export function validateContracts(contracts?: ContractSettings): Contract[]

export type Contract =
	| "control-row"
	| "switcher"
	| "row-list"
	| "card-grid"
	| "label"
	| "control-floor"
	| "clipped-text"
	| "no-sideways-scroll"
	| "data-align"
	| "tone-step"
	| "item-gap"
	| "heading-step"
	| "accent-load"

export type ColorScheme = "dark" | "light"

/** A contract is on unless it is switched off here, with the reason. */
export type ContractSettings = Partial<Record<Contract, { enabled: true } | { enabled: false; reason: string }>>

export interface KnownViolation {
	contract: Contract
	selector: string
	reason: string
	paths?: string[]
	widths?: number[]
	textSizes?: number[]
	locales?: string[]
	colorSchemes?: ColorScheme[]
	spacing?: boolean
}

export type LayoutPath = string | { path: string; expectPrimitives: 0 }

export interface Cell {
	path: string
	expectPrimitives?: 0
	colorScheme?: ColorScheme
	width: number
	textSize: number
	spacing: boolean
}

export interface Violation {
	contract: Contract
	selector: string
	message: string
	known: boolean
}

export interface Report {
	primitives: number
	/** Text on an image or gradient: counted, never judged. */
	unmeasured: number
	violations: Violation[]
	stale: KnownViolation[]
}

export function settle(page: Page, path: string): Promise<number>

export function checkLayout(
	page: Page,
	cell: Cell,
	options?: { locale?: string; known?: KnownViolation[]; checkLang?: boolean; contracts?: ContractSettings },
): Promise<{ report: Report; errors: string[]; notes: string[] }>

/** False when the page ignores prefers-color-scheme, so light cells would test dark twice. */
export function themesDiffer(page: Page, path: string): Promise<boolean>

export function layoutSuite(options: {
	paths: LayoutPath[]
	locales?: string[]
	known?: KnownViolation[]
	checkLang?: boolean
	contracts?: ContractSettings
	colorSchemes?: ColorScheme[]
}): void

export interface VitalsBudget {
	/** Largest Contentful Paint in ms */
	lcp: number
	/** Cumulative Layout Shift, worst session window */
	cls: number
}

export const VITALS_BUDGET: VitalsBudget

/** Optional, Chromium only. Localhost numbers are lab numbers. */
export function measureVitals(
	page: Page,
	url: string,
	options?: { budget?: VitalsBudget; settleMs?: number },
): Promise<{ lcp: number | null; cls: number | null; errors: string[] }>
