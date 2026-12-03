// Recognize common description formatting without parsing or executing markup.
export function hasCommentHtml(value: string) {
  return /<(?:b|blockquote|br|code|div|em|h[1-6]|i|li|ol|p|pre|span|strong|table|u|ul)(?=[\s/>])/i.test(value)
}
