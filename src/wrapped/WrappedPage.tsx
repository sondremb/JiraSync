import React, { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { config } from "../Utils/envUtils";
import { classNames } from "../Utils/classNames";
import { wrappedCards, type WrappedCard, type CardTheme } from "./cards";
import { JiraRateLimitedError } from "./quota";
import { useWrapped } from "./useWrapped";
import { WrappedDebug } from "./WrappedDebug";
import { loadSteps } from "./loadWrappedData";
import { wrappedYear } from "./year";
import styles from "./Wrapped.module.css";

export const WrappedPage: React.FC = () => {
	const { data, error, step } = useWrapped(wrappedYear);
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
				<WrappedDebug usage={data?.usage} accountId={data?.accountId} />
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
					{card.lines.length > 0 && (
						<ul className={styles.card__lines}>
							{card.lines.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
					)}
				</>
			) : (
				<>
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
