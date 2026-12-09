import React, { useEffect, useRef } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import { config } from "../Utils/envUtils";
import { classNames } from "../Utils/classNames";
import {
	wrappedCards,
	type CardTheme,
	type CardVisual,
	type WrappedCard,
} from "./cards";
import { JiraRateLimitedError } from "./quota";
import { useWrapped } from "./useWrapped";
import { WrappedDebug } from "./WrappedDebug";
import { loadSteps } from "./loadWrappedData";
import { wrappedYear } from "./year";
import styles from "./Wrapped.module.css";

export const WrappedPage: React.FC = () => {
	const { as: viewAs } = useSearch({ from: "/wrapped" });
	const { data, error, step } = useWrapped(wrappedYear, viewAs);
	const scroller = useRef<HTMLDivElement>(null);
	const cards = data ? wrappedCards(data.stats, data.generatedOn) : null;

	// Focus the scroller so arrow keys, Page Down and Space move between cards.
	useEffect(() => {
		scroller.current?.focus();
	}, [cards !== null]);

	return (
		<div
			ref={scroller}
			className={classNames(styles.palette, styles.wrapped)}
			tabIndex={-1}
		>
			<Link
				to="/"
				className={styles.wrapped__close}
				aria-label="Lukk"
				title="Lukk"
			>
				×
			</Link>
			{cards ? (
				cards.map((card, index) => (
					<Card key={card.id} card={card} index={index} count={cards.length} />
				))
			) : error ? (
				<ErrorCard error={error} />
			) : (
				<StatusCard theme="sunrise">
					<div className={styles.status__gift} aria-hidden>
						🎁
					</div>
					<p className={styles.status__message} role="status">
						{step ?? loadSteps[0]}
					</p>
				</StatusCard>
			)}
			{config.debug && (
				<WrappedDebug
					usage={data?.usage}
					accountId={data?.accountId}
					viewingAs={data?.viewingAs}
				/>
			)}
		</div>
	);
};

const themeClass = (theme: CardTheme) =>
	classNames(styles.palette, styles[`palette--${theme}`], styles.card);

const StatusCard: React.FC<{ theme: CardTheme; children: React.ReactNode }> = ({
	theme,
	children,
}) => (
	<section className={themeClass(theme)}>
		<div className={styles.card__content}>{children}</div>
	</section>
);

const ErrorCard: React.FC<{ error: Error }> = ({ error }) => (
	<StatusCard theme="night">
		<div className={styles.status__gift} aria-hidden>
			{error instanceof JiraRateLimitedError ? "☕" : "🙈"}
		</div>
		<p className={styles.status__message} role="alert">
			{error instanceof JiraRateLimitedError
				? "Jira trenger en pause, prøv igjen litt senere."
				: "Noe gikk galt da vi pakket inn året ditt."}
		</p>
		<p className={styles.card__lines}>
			<Link to="/" className={styles.status__link}>
				Tilbake til JiraSync
			</Link>
		</p>
	</StatusCard>
);

const Card: React.FC<{ card: WrappedCard; index: number; count: number }> = ({
	card,
	index,
	count,
}) => (
	<section
		className={themeClass(card.theme)}
		aria-label={`Kort ${index + 1} av ${count}`}
		data-card={card.id}
	>
		<span className={styles.card__counter} aria-hidden>
			{index + 1} / {count}
		</span>
		<div className={styles.card__content}>
			{card.kind === "story" ? (
				<>
					<p className={styles.card__kicker}>{card.kicker}</p>
					<h2
						className={classNames(
							styles.card__headline,
							card.headline.length > 9 && styles["card__headline--long"],
						)}
					>
						{card.headline}
					</h2>
					{card.caption && (
						<p className={styles.card__caption}>{card.caption}</p>
					)}
					{card.visual && <Visual visual={card.visual} />}
					{card.lines.length > 0 && (
						<ul className={styles.card__lines}>
							{card.lines.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
					)}
					{card.notes && card.notes.length > 0 && (
						<dl className={styles.card__notes}>
							{card.notes.map((note) => (
								<div key={note.label}>
									<dt className={styles["card__note-label"]}>{note.label}</dt>
									<dd className={styles["card__note-text"]}>{note.text}</dd>
								</div>
							))}
						</dl>
					)}
				</>
			) : (
				<>
					<p className={styles.card__kicker}>{card.kicker}</p>
					<h2 className={styles.outro__title}>{card.title}</h2>
					<dl className={styles.outro__facts}>
						{card.facts.map((fact) => (
							<div
								key={fact.label}
								className={classNames(
									styles.outro__fact,
									fact.wide && styles["outro__fact--wide"],
								)}
							>
								<dt className={styles.outro__label}>{fact.label}</dt>
								<dd className={styles.outro__value}>{fact.value}</dd>
								{fact.detail && (
									<dd className={styles.outro__detail}>{fact.detail}</dd>
								)}
							</div>
						))}
					</dl>
					<p className={styles.outro__asOf}>{card.asOf}</p>
				</>
			)}
		</div>
		<span className={styles.card__brand} aria-hidden>
			Jira Wrapped {wrappedYear}
		</span>
	</section>
);

const Visual: React.FC<{ visual: CardVisual }> = ({ visual }) => {
	switch (visual.kind) {
		case "bars":
			return (
				<div className={styles.bars} role="img" aria-label={barsLabel(visual)}>
					{visual.bars.map((bar) => (
						<div
							key={bar.label}
							className={classNames(
								styles.bars__bar,
								bar.highlight && styles["bars__bar--highlight"],
							)}
						>
							<span className={styles.bars__value}>{bar.text}</span>
							<span
								className={styles.bars__fill}
								style={{ blockSize: `${Math.max(bar.height, 0.02) * 100}%` }}
							/>
							<span className={styles.bars__label}>{bar.label}</span>
						</div>
					))}
				</div>
			);
		case "list":
			return (
				<ol className={styles.list}>
					{visual.rows.map((row) => (
						<li key={row.key} className={styles.list__row}>
							{row.rank && (
								<span className={styles.list__rank}>{row.rank}</span>
							)}
							<span className={styles.list__name}>
								<span className={styles.list__key}>{row.key}</span>
								{row.detail && (
									<span className={styles.list__detail}>{row.detail}</span>
								)}
							</span>
							<span className={styles.list__value}>{row.value}</span>
						</li>
					))}
				</ol>
			);
		case "facts":
			return (
				<dl className={styles.outro__facts}>
					{visual.facts.map((fact) => (
						<div key={fact.label} className={styles.outro__fact}>
							<dt className={styles.outro__label}>{fact.label}</dt>
							<dd className={styles.outro__value}>{fact.value}</dd>
						</div>
					))}
				</dl>
			);
	}
};

const barsLabel = (visual: Extract<CardVisual, { kind: "bars" }>) =>
	visual.bars.map((bar) => `${bar.label}: ${bar.text || "0"} timer`).join(", ");
