import {
	PublicClientApplication,
	BrowserCacheLocation,
	AuthenticationResult,
	EventType,
	InteractionType,
	type IPublicClientApplication,
} from "@azure/msal-browser";
import { MsalProvider, MsalAuthenticationTemplate } from "@azure/msal-react";
import React from "react";
import { config, isFakeBackend } from "../../Utils/envUtils";
import { createFakeMsal } from "../../fake/fakeMsal";
import { employeeIdOf, type EmployeeId } from "./employeeId";

/** The part of MSAL the app uses outside `BekkEntraLogin`. */
export type BekkMsal = Pick<
	IPublicClientApplication,
	"getActiveAccount" | "acquireTokenSilent" | "logoutRedirect"
>;

// Konfigurer og opprett MSAL-instans. I fake mode lages den aldri, så vi
// aldri sendes til Microsoft.
export const msalInstance: BekkMsal = isFakeBackend
	? createFakeMsal()
	: createMsal();

// Oppsettet kjøres én gang, når modulen lastes, slik at event-callbacken er
// registrert før MsalProvider behandler redirect-svaret fra innloggingen.
function createMsal(): PublicClientApplication {
	const instance = new PublicClientApplication({
		auth: {
			clientId: config.bekk.clientId,
			authority: `https://login.microsoftonline.com/${config.bekk.tenantId}`,
			// Kun origin er registrert som redirect URI i Azure. MSAL sender
			// brukeren tilbake til siden innloggingen startet fra etterpå
			// (navigateToLoginRequestUrl, på som standard).
			// Med avsluttende "/", som MSAL sendte da innlogging startet fra "/".
			redirectUri: `${window.location.origin}/`,
		},
		cache: {
			cacheLocation: BrowserCacheLocation.LocalStorage,
		},
	});

	// Sett aktiv konto umiddelbart etter suksessfull autentisering
	instance.addEventCallback((event) => {
		const account = (event.payload as AuthenticationResult)?.account;
		if (event.eventType === EventType.LOGIN_SUCCESS && account) {
			instance.setActiveAccount(account);
		}
	});

	void instance.initialize().then(() => {
		// Sett aktiv konto dersom den finnes, men ikke enda er satt
		if (!instance.getActiveAccount() && instance.getAllAccounts().length > 0) {
			instance.setActiveAccount(instance.getAllAccounts()[0]);
		}
	});

	return instance;
}

export function getEmployeeId(): EmployeeId {
	const employeeId = employeeIdOf(msalInstance.getActiveAccount());
	if (employeeId === undefined) {
		throw new Error("No employee ID found!");
	}
	return employeeId;
}

/**
 * The employee's photo, as Bekk's other internal pages load it. No default
 * image (`d_`), so a missing photo is a 404 and the caller can fall back.
 */
export const bekkPhotoUrl = (employeeId: EmployeeId): string =>
	`https://res.cloudinary.com/bekkimg/w_64,h_64,c_thumb,g_face/${employeeId}`;

export const BekkEntraLogin = ({ children }: React.PropsWithChildren<{}>) => {
	if (isFakeBackend) {
		return <>{children}</>;
	}
	return (
		<MsalLogin instance={msalInstance as PublicClientApplication}>
			{children}
		</MsalLogin>
	);
};

// Takes the real instance as a prop so the body below can keep using MSAL's full API.
const MsalLogin = ({
	instance: msalInstance,
	children,
}: React.PropsWithChildren<{ instance: PublicClientApplication }>) => {
	// Scope er kun nødvendig dersom appen prater med Bekk-apier
	const authRequest = {
		scopes: [config.bekk.scope, "openid", "profile"],
	};

	return (
		<MsalProvider instance={msalInstance}>
			{/* Denne håndterer automatisk redirect til innlogging 
        dersom brukeren ikke er innlogget/må reautentisere seg */}
			<MsalAuthenticationTemplate
				interactionType={InteractionType.Redirect}
				authenticationRequest={authRequest}
			>
				{children}
			</MsalAuthenticationTemplate>
		</MsalProvider>
	);
};
