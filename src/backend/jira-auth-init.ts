import "dotenv/config";
import { Handler } from "@netlify/functions";
import * as client from "openid-client";
import { StatusCode } from "../Utils/statuscode";
import cookie from "cookie";
import { cookieNames, getOpenidClientConfig } from "./utils";
import { jiraAuthPaths } from "../login/jira/authPaths";
import { safeNext } from "../login/safeNext";
import { serializeLoginFlow } from "./loginFlow";

export const handler: Handler = async (event) => {
	const config = await getOpenidClientConfig();

	const selfBaseUrl =
		process.env.OVERRIDE_DEPLOY_URL ??
		process.env.DEPLOY_PRIME_URL ??
		process.env.URL;
	if (!selfBaseUrl) {
		throw new Error("DEPLOY_URL must be set");
	}

	const codeVerifier = client.randomPKCECodeVerifier();
	const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
	const scopes = ["read:jira-work", "read:jira-user", "offline_access"];

	const parameters = {
		code_challenge: codeChallenge,
		code_challenge_method: "S256",
		redirect_uri: `${selfBaseUrl}${jiraAuthPaths.callback}`,
		scope: scopes.join(" "),
		prompt: "consent",
	};

	const authorizationUrl = client.buildAuthorizationUrl(config, parameters);

	const setCookieHeader = cookie.stringifySetCookie({
		name: cookieNames.loginFlow,
		value: serializeLoginFlow({
			codeVerifier,
			next: safeNext(event.queryStringParameters?.next),
		}),
		httpOnly: true,
		maxAge: 60 * 5,
	});

	return {
		statusCode: StatusCode.Found302,
		headers: {
			Location: authorizationUrl.href,
			"Set-Cookie": setCookieHeader,
		},
	};
};
