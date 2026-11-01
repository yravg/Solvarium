# Chat tab: note for the ribbon session

The Chat tab does not change `Ribbon.jsx` or `ribbonPref.js`, so no hunk is needed there. Rebase has nothing to resolve in those two files.

The tab lives in `app/src/workspace/shell/ChatTab.jsx`. It is mounted in `app/src/views/Header.jsx`:

```jsx
{tree ? null : <ChatTab app={app} tabs={tabMap} />}
{tree ? null : <FileTab app={app} m={m} tabs={tabMap} />}
```

It keeps the `rb-file` class for shared styling and adds `rb-chat`. If the ribbon session changes `.rb-file` styles, Chat follows. `KeyTips.jsx` lists `rb-chat` first in `TABS`, so Alt gives it the letter C.

Reference check: the Milestone site has no Chat ribbon tab. Its chat is the full main page reached by New chat in the sidebar, so Chat here opens the full-page Agent screen.
