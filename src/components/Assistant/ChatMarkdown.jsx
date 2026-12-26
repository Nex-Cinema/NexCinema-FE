import { Fragment } from 'react';
import { parseMarkdownBlocks } from '../../utils/chatMarkdown';

const renderInline = (tokens, keyPrefix) =>
  tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (token.type === 'strong') return <strong key={key}>{token.value}</strong>;
    if (token.type === 'em') return <em key={key}>{token.value}</em>;
    if (token.type === 'code') return <code key={key}>{token.value}</code>;
    return <Fragment key={key}>{token.value}</Fragment>;
  });

const ChatMarkdown = ({ text }) => {
  if (!text) return null;
  const blocks = parseMarkdownBlocks(text);
  if (!blocks.length) return null;
  return (
    <div className="chat-markdown">
      {blocks.map((block, bIdx) => {
        if (block.type === 'ul') {
          return (
            <ul key={bIdx}>
              {block.items.map((tokens, iIdx) => <li key={iIdx}>{renderInline(tokens, `${bIdx}-${iIdx}`)}</li>)}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={bIdx}>
              {block.items.map((tokens, iIdx) => <li key={iIdx}>{renderInline(tokens, `${bIdx}-${iIdx}`)}</li>)}
            </ol>
          );
        }
        return (
          <p key={bIdx}>
            {block.lines.map((tokens, lIdx) => (
              <Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInline(tokens, `${bIdx}-${lIdx}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
};

export default ChatMarkdown;
