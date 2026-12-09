import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { jiraAuthenticationContext } from "../login/jira/authContext";
import { classNames } from "../Utils/classNames";
import { getSafeStorage } from "../Utils/safeStorage";
import { isTeaserDismissed, dismissTeaser } from "./teaser";
import { wrappedYear } from "./year";
import styles from "./Wrapped.module.css";

/** The front page's invitation to `/wrapped`, while logged in to Jira and until dismissed. */
export const WrappedTeaser: React.FC = () => {
	const [dismissed, setDismissed] = useState(() =>
		isTeaserDismissed(getSafeStorage(), wrappedYear),
	);
	const { data: auth } = useQuery({
		queryKey: ["wrapped", "jiraAuth"],
		queryFn: () => jiraAuthenticationContext.getAccessToken(),
		enabled: !dismissed,
	});
	if (dismissed || auth?.kind !== "authenticated") return null;

	return (
		<aside
			className={classNames(
				styles.palette,
				styles["palette--sunrise"],
				styles.teaser,
			)}
		>
			<Link to="/wrapped" className={styles.teaser__link}>
				<p className={styles.teaser__title}>
					Ditt Jira-år {wrappedYear} er klart 🎁
				</p>
				<p className={styles.teaser__text}>
					Timer, saker og et par vaner vi la merke til. Ta en titt →
				</p>
			</Link>
			<button
				type="button"
				className={styles.teaser__close}
				aria-label="Skjul"
				title="Skjul"
				onClick={() => {
					dismissTeaser(getSafeStorage(), wrappedYear);
					setDismissed(true);
				}}
			>
				×
			</button>
		</aside>
	);
};
