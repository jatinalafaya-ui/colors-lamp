const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "public", "js", "code.js"), "utf8");

function loadPage(cookie = "")
{
	const elements = {};
	const paragraph = { innerHTML: "" };
	const requests = [];

	class FakeXMLHttpRequest
	{
		constructor()
		{
			this.headers = {};
			this.readyState = 0;
			this.status = 0;
			this.responseText = "";
			requests.push(this);
		}

		open(method, url, async)
		{
			this.method = method;
			this.url = url;
			this.async = async;
		}

		setRequestHeader(name, value)
		{
			this.headers[name] = value;
		}

		send(body)
		{
			this.body = body;
		}

		respond(status, data)
		{
			this.readyState = 4;
			this.status = status;
			this.responseText = JSON.stringify(data);
			this.onreadystatechange.call(this);
		}
	}

	const document = {
		cookie,
		getElementById(id)
		{
			if (!elements[id])
			{
				elements[id] = { value: "", innerHTML: "" };
			}
			return elements[id];
		},
		getElementsByTagName(tag)
		{
			return tag === "p" ? [paragraph] : [];
		}
	};

	const window = { location: { href: "" } };
	const context = vm.createContext({ document, window, XMLHttpRequest: FakeXMLHttpRequest, JSON, Date, parseInt });
	vm.runInContext(source, context);

	return { context, document, window, elements, paragraph, requests };
}

test("doLogin posts the login and password as JSON to Login.php", () => {
	const page = loadPage();
	page.elements.loginName = { value: "rickl", innerHTML: "" };
	page.elements.loginPassword = { value: "secret", innerHTML: "" };

	page.context.doLogin();

	assert.equal(page.requests.length, 1);
	const xhr = page.requests[0];
	assert.equal(xhr.method, "POST");
	assert.equal(xhr.url, "LAMPAPI/Login.php");
	assert.equal(xhr.async, true);
	assert.equal(xhr.headers["Content-type"], "application/json; charset=UTF-8");
	assert.deepEqual(JSON.parse(xhr.body), { login: "rickl", password: "secret" });
});

test("doLogin shows an error and stays on the page when the API returns id 0", () => {
	const page = loadPage();

	page.context.doLogin();
	page.requests[0].respond(200, { id: 0, firstName: "", lastName: "", error: "No Records Found" });

	assert.equal(page.elements.loginResult.innerHTML, "User/Password combination incorrect");
	assert.equal(page.window.location.href, "");
	assert.equal(page.document.cookie, "");
});

test("doLogin saves the user in a cookie and opens color.html on success", () => {
	const page = loadPage();

	page.context.doLogin();
	page.requests[0].respond(200, { id: 7, firstName: "Ann", lastName: "Lee", error: "" });

	assert.match(page.document.cookie, /^firstName=Ann,lastName=Lee,userId=7;expires=/);
	assert.equal(page.window.location.href, "color.html");
});

test("doLogin ignores responses that are not HTTP 200", () => {
	const page = loadPage();

	page.context.doLogin();
	page.requests[0].respond(500, { id: 7, firstName: "Ann", lastName: "Lee", error: "" });

	assert.equal(page.window.location.href, "");
	assert.equal(page.document.cookie, "");
});

test("readCookie shows the logged-in name from the cookie", () => {
	const page = loadPage("firstName=Ann,lastName=Lee,userId=7");

	page.context.readCookie();

	assert.equal(page.elements.userName.innerHTML, "Logged in as Ann Lee");
	assert.equal(page.window.location.href, "");
});

test("readCookie sends the user back to index.html when there is no user ID", () => {
	const page = loadPage("");

	page.context.readCookie();

	assert.equal(page.window.location.href, "index.html");
});

test("doLogout expires the cookie and returns to index.html", () => {
	const page = loadPage("firstName=Ann,lastName=Lee,userId=7");

	page.context.doLogout();

	assert.match(page.document.cookie, /expires = Thu, 01 Jan 1970 00:00:00 GMT/);
	assert.equal(page.window.location.href, "index.html");
});

test("addColor posts the color with the logged-in user ID and reports success", () => {
	const page = loadPage("firstName=Ann,lastName=Lee,userId=7");
	page.context.readCookie();
	page.elements.colorText = { value: "Teal", innerHTML: "" };

	page.context.addColor();

	const xhr = page.requests[0];
	assert.equal(xhr.url, "LAMPAPI/AddColor.php");
	assert.deepEqual(JSON.parse(xhr.body), { color: "Teal", userId: 7 });

	xhr.respond(200, { error: "" });
	assert.equal(page.elements.colorAddResult.innerHTML, "Color has been added");
});

test("searchColor posts the search text and lists each result on its own line", () => {
	const page = loadPage("firstName=Ann,lastName=Lee,userId=7");
	page.context.readCookie();
	page.elements.searchText = { value: "bl", innerHTML: "" };

	page.context.searchColor();

	const xhr = page.requests[0];
	assert.equal(xhr.url, "LAMPAPI/SearchColors.php");
	assert.deepEqual(JSON.parse(xhr.body), { search: "bl", userId: 7 });

	xhr.respond(200, { results: ["Blue", "Black", "Blush"], error: "" });
	assert.equal(page.elements.colorSearchResult.innerHTML, "Color(s) has been retrieved");
	assert.equal(page.paragraph.innerHTML, "Blue<br />\r\nBlack<br />\r\nBlush");
});

test("searchColor leaves the list empty when nothing matches", () => {
	const page = loadPage("firstName=Ann,lastName=Lee,userId=7");
	page.context.readCookie();

	page.context.searchColor();
	page.requests[0].respond(200, { results: [], error: "No Records Found" });

	assert.equal(page.paragraph.innerHTML, "");
});
