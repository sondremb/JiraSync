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

/** How many decoration layouts `Wrapped.module.css` has: the base one, then `card--deco-1` and up. */
const decoCount = 5;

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
		className={classNames(
			themeClass(card.theme),
			styles[`card--deco-${index % decoCount}`],
		)}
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
		case "heatmap":
			return <Heatmap visual={visual} />;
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

/** The year in two halves, side by side when there is room, stacked when not. */
const Heatmap: React.FC<{
	visual: Extract<CardVisual, { kind: "heatmap" }>;
}> = ({ visual }) => {
	const half = Math.ceil(visual.weeks.length / 2);
	const halves = [visual.weeks.slice(0, half), visual.weeks.slice(half)];
	return (
		<figure className={styles.heatmap}>
			<div
				className={styles.heatmap__grid}
				role="img"
				aria-label={visual.label}
			>
				{halves.map((weeks, index) => (
					<div key={index} className={styles.heatmap__half}>
						{weeks.map((week, column) => (
							<div key={column} className={styles.heatmap__week}>
								<span className={styles.heatmap__month}>{week.month}</span>
								<span
									className={classNames(
										styles.heatmap__days,
										week.busiest && styles["heatmap__days--busiest"],
									)}
								>
									{week.days.map((level, day) => (
										<span
											key={day}
											className={classNames(
												styles.heatmap__day,
												level !== null && styles[`heatmap__day--${level}`],
											)}
										/>
									))}
								</span>
							</div>
						))}
					</div>
				))}
			</div>
			<figcaption className={styles.heatmap__legend} aria-hidden>
				Færre timer
				{([1, 2, 3, 4] as const).map((level) => (
					<span
						key={level}
						className={classNames(
							styles.heatmap__day,
							styles[`heatmap__day--${level}`],
						)}
					/>
				))}
				Flere
			</figcaption>
		</figure>
	);
};
