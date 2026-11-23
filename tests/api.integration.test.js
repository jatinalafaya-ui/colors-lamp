const test = require("node:test");
const assert = require("node:assert/strict");

const apiBase = process.env.API_BASE || "http://127.0.0.1:8000/LAMPAPI";
const login = process.env.TEST_LOGIN;
const password = process.env.TEST_PASSWORD;

async function post(endpoint, body)
{
	const response = await fetch(`${apiBase}/${endpoint}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body)
	});
	assert.equal(response.status, 200);
	return JSON.parse(await response.text());
}

test("Login.php returns the user's ID and name for valid credentials", async () => {
	const data = await post("Login.php", { login, password });

	assert.deepEqual(Object.keys(data).sort(), ["error", "firstName", "id", "lastName"]);
	assert.equal(typeof data.id, "number");
	assert.ok(data.id > 0);
	assert.equal(data.firstName, "Test");
	assert.equal(data.lastName, "User");
	assert.equal(data.error, "");
});

test("Login.php returns id 0 and an error for a wrong password", async () => {
	const data = await post("Login.php", { login, password: `${password}-wrong` });

	assert.equal(data.id, 0);
	assert.equal(data.firstName, "");
	assert.equal(data.lastName, "");
	assert.equal(data.error, "No Records Found");
});

test("AddColor.php stores a color that SearchColors.php then finds by partial name", async () => {
	const user = await post("Login.php", { login, password });
	const color = `Teal${Date.now()}`;

	const added = await post("AddColor.php", { color, userId: user.id });
	assert.deepEqual(added, { error: "" });

	const found = await post("SearchColors.php", { search: color.slice(1, 6), userId: user.id });
	assert.ok(Array.isArray(found.results));
	assert.ok(found.results.includes(color));
	assert.equal(found.error, "");
});

test("SearchColors.php returns an empty list and an error when nothing matches", async () => {
	const user = await post("Login.php", { login, password });

	const data = await post("SearchColors.php", { search: "no-such-color-zzz", userId: user.id });

	assert.deepEqual(data.results, []);
	assert.equal(data.error, "No Records Found");
});
