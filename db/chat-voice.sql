-- 已有库升级时执行一次。若已有以 media_url 为首列的等效索引，跳过。
ALTER TABLE messages ADD INDEX idx_messages_media (media_url(96));
