package com.margelo.nitro.appiconchanger

import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri

/**
 * Registers [AppIconTask] as the app starts. Android creates an app's content providers before
 * the Application's `onCreate`, so this needs no code in the app. It serves nothing.
 */
class AppIconStartup : ContentProvider() {
  override fun onCreate(): Boolean {
    (context?.applicationContext as? Application)?.let(AppIconTask::install)
    return true
  }

  override fun query(
    uri: Uri,
    projection: Array<out String>?,
    selection: String?,
    selectionArgs: Array<out String>?,
    sortOrder: String?,
  ): Cursor? = null

  override fun getType(uri: Uri): String? = null

  override fun insert(uri: Uri, values: ContentValues?): Uri? = null

  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0

  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0
}
