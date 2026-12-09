import React, { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { clearRawCache } from "./rawCache";
import type { QuotaUsage } from "./quota";
import { clearCachedStats, type CachedStats } from "./statsCache";
import { getSafeStorage } from "../Utils/safeStorage";
import { wrappedYear } from "./year";
import styles from "./Wrapped.module.css";

/**
 * With `VITE_DEBUG`: what the last load cost Jira's shared quota, and cache
 * controls. In dev also a field to switch to a colleague's year, and a
 * download of the stats as JSON, to collect samples for tuning outside the repo.
 */
export const WrappedDebug: React.FC<{
	result: CachedStats | undefined;
	accountId: string | undefined;
	viewingAs: string | undefined;
}> = ({ result, accountId, viewingAs }) => {
	const queryClient = useQueryClient();
	const recompute = () => {
		if (accountId) clearCachedStats(getSafeStorage(), accountId, wrappedYear);
		void queryClient.resetQueries({ queryKey: ["wrapped"] });
	};
	const usage: QuotaUsage | undefined = result?.usage;

	return (
		<div className={styles.debug}>
			{viewingAs && <span>Viser året til {viewingAs}</span>}
			<span>
				Siste lasting:{" "}
				{usage ? `${usage.requests} kall, ca. ${usage.points} poeng` : "ukjent"}
			</span>
			<div className={styles.debug__buttons}>
				<button
					type="button"
					className={styles.debug__button}
					onClick={recompute}
				>
					Beregn på nytt
				</button>
				{import.meta.env.DEV && (
					<button
						type="button"
						className={styles.debug__button}
						onClick={() => void clearRawCache()}
					>
						Tøm rå-cache
					</button>
				)}
			</div>
			{import.meta.env.DEV && (
				<>
					<ViewAsForm />
					{result && <DownloadForm result={result} />}
				</>
			)}
		</div>
	);
};

/** Dev only: switches `?as=` to another colleague, or back to you when empty. */
const ViewAsForm: React.FC = () => {
	const navigate = useNavigate();
	const [query, setQuery] = useState("");
	return (
		<form
			className={styles.debug__buttons}
			onSubmit={(event) => {
				event.preventDefault();
				const as = query.trim();
				void navigate({ to: "/wrapped", search: as ? { as } : {} });
				setQuery("");
			}}
		>
			<input
				className={styles.debug__input}
				value={query}
				onChange={(event) => setQuery(event.target.value)}
				placeholder="Navn, e-post eller ID"
				aria-label="Vis året til"
			/>
			<button type="submit" className={styles.debug__button}>
				Vis
			</button>
		</form>
	);
};

/**
 * Dev only: saves the stats as `<label>.json`. The file holds the label, not
 * the colleague's name, so a sample can be named by role (`dev-junior-2`).
 */
const DownloadForm: React.FC<{ result: CachedStats }> = ({ result }) => {
	const [label, setLabel] = useState("");
	return (
		<form
			className={styles.debug__buttons}
			onSubmit={(event) => {
				event.preventDefault();
				const name = label.trim() || "sample";
				download(`${name}.json`, {
					label: name,
					generatedOn: result.generatedOn,
					stats: result.stats,
				});
				setLabel("");
			}}
		>
			<input
				className={styles.debug__input}
				value={label}
				onChange={(event) => setLabel(event.target.value)}
				placeholder="Rolle, f.eks. dev-junior-2"
				aria-label="Etikett for nedlastingen"
			/>
			<button type="submit" className={styles.debug__button}>
				Last ned stats
			</button>
		</form>
	);
};

function download(fileName: string, value: unknown) {
	const blob = new Blob([JSON.stringify(value, null, "\t")], {
		type: "application/json",
	});
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = fileName;
	link.click();
	URL.revokeObjectURL(url);
}
