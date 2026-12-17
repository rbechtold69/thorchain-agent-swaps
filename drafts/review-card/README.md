# Review card for `prepare_swap`

Draft, December 17, 2026. Not an official THORChain file.

`card.html` is one self-contained page, written to the MCP Apps standard (version 2026-01-26). An assistant that supports the standard shows it inside the chat when the server's `prepare_swap` tool returns. What it shows, what it refuses and how to wire it in are in `../server-changes-2.md`, section 3.

    npm install jsdom
    node test.js

The test plays the assistant's side of the conversation with the card, using what the live server returned on December 17, 2026. It has not been tried inside a real assistant.
