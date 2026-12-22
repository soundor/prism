/**
 * For every dialog as high as its content. At some editor scales the content
 * rounds to a fraction of a pixel higher than the dialog's scroll area. The
 * dialog (`@soundor/components` 0.10) then makes itself scroll, with wider
 * margins, which round back, and so on: it flickers. Moved up, the content
 * ends inside the scroll area however it rounds.
 */
export const dialogStyles = { body: { top: -2 } } as const;
