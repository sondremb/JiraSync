import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { clearRawCache } from "./rawCache";
import type { QuotaUsage } from "./quota";
import { clearCachedStats } from "./statsCache";
import { getSafeStorage } from "../Utils/safeStorage";
import { wrappedYear } from "./year";
import styles from "./Wrapped.module.css";

/** With `VITE_DEBUG`: what the last load cost Jira's shared quota, and cache controls. */
export const WrappedDebug: React.FC<{
	usage: QuotaUsage | undefined;
	accountId: string | undefined;
	viewingAs: string | undefined;
}> = ({ usage, accountId, viewingAs }) => {
	const queryClient = useQueryClient();
	const recompute = () => {
		if (accountId) clearCachedStats(getSafeStorage(), accountId, wrappedYear);
		void queryClient.resetQueries({ queryKey: ["wrapped"] });
	};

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
		</div>
	);
};
