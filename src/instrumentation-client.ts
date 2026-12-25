import { tabBuilding, withTabBuilding } from "@/lib/tab-building";

// Runs once per page load, before anything can be clicked. Every save says which building the tab was opened for.
const send = window.fetch;
window.fetch = (input, init) => send.call(window, input, init?.headers ? withTabBuilding(init, tabBuilding()) : init);
